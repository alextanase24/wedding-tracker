import { InjectionToken, Injectable, Signal, computed, inject, signal } from '@angular/core';

import { ApiService } from './api.service';
import { appErrorMessage } from './app-error';
import { I18nService } from './i18n/i18n.service';
import { EventContextService } from './services/event-context.service';
import { ToastService } from './services/toast.service';
import {
  Event,
  NewTask,
  Nomenclature,
  Task,
  TaskFilter,
  TaskPatch,
  TaskSummary,
} from './models';
import { formatDate, parseIsoDate, toIsoDate } from '../shared/util/date.util';

/** Tipul de nomenclator folosit de modulul sarcinilor. */
export const TASK_NOMENCLATURE_KINDS = {
  category: 'task_category',
} as const;

/** Ceasul injectabil, pentru testarea limitelor de bucket. */
export const TASK_CLOCK = new InjectionToken<() => Date>('TASK_CLOCK');

/** Eticheta grupului pentru sarcinile fără categorie. */
const NO_CATEGORY_LABEL = 'Fără categorie';

/** Eticheta grupului pentru sarcinile finalizate, când sunt grupate pe categorii. */
const DONE_GROUP_LABEL = 'Finalizate';

/** Cheile de stare folosite de filtrul de sarcină. */
export type TaskStatusFilter = 'open' | 'done' | 'all';

/** Tipurile de grupare cerute de vederea paginii. */
export type TaskGrouping = 'due' | 'category';

/** Cheile bucketurilor de scadență, în ordinea de afișare. */
export type TaskDueBucketKey = 'overdue' | 'thisWeek' | 'thisMonth' | 'later' | 'noDue' | 'done';

/** Un grup din vederea sarcinilor, sortat după criteriul cerut. */
export interface TaskGroup {
  /** Cheia bucket-ului; `null` pentru grupurile de categorie. */
  readonly bucket: TaskDueBucketKey | null;
  /** Eticheta afișată a grupului. */
  readonly label: string;
  /** Rândurile grupului, în ordinea cerută de sortare. */
  readonly rows: readonly TaskRow[];
}

/** Un rând din vederea sarcinilor, cu etichetele derivate. */
export interface TaskRow {
  /** Sarcina. */
  readonly task: Task;
  /** Eticheta formatei a scadenței. */
  readonly dueText: string;
  /** Eticheta formatei a finalizării. */
  readonly doneText: string;
  /** Cheia de traducere a categoriei, dacă există. */
  readonly categoryLabelKey: string | null;
}

/** Sumarul curent al sarcinilor, cu următoarele trei deschise. */
export type TaskSummaryView = TaskSummary;

/**
 * Starea reacțivă a sarcinilor: listă filtrată după evenimentul selectat
 * (plus generale) și filtrele curente, grupată pe scadență sau categorie,
 * cu sumar, operații optimiste de finalizare, ștergere cu anulare și operații
 * în bloc care reîncarcă datele.
 */
@Injectable({ providedIn: 'root' })
export class TasksStore {
  private readonly api: ApiService = inject(ApiService);
  private readonly eventContext: EventContextService = inject(EventContextService);
  private readonly toast: ToastService = inject(ToastService);
  private readonly i18n: I18nService = inject(I18nService);

  /** Ceas injectabil, pentru testarea limitelor de bucket. */
  private readonly clock: () => Date = inject(TASK_CLOCK, { optional: true }) ?? (() => new Date());

  private readonly tasksState = signal<readonly Task[]>([]);
  private readonly categoriesState = signal<readonly Nomenclature[]>([]);
  private readonly eventsState = signal<readonly Event[]>([]);
  private readonly summaryState = signal<TaskSummary | null>(null);
  private readonly loadingState = signal<boolean>(false);
  private readonly errorState = signal<string | null>(null);

  /** Tokenul ultimei încărcări, ca un răspuns vechi să nu suprascrie rezultate noi. */
  private loadToken = 0;

  private readonly searchState = signal<string>('');
  private readonly categoryFilterState = signal<number | null>(null);
  private readonly statusFilterState = signal<TaskStatusFilter>('open');
  private readonly onlyOverdueState = signal<boolean>(false);
  private readonly groupingState = signal<TaskGrouping>('due');
  private readonly sortState = signal<string>('due');

  /** Sarcinile vizibile, așa cum au fost încărcate. */
  readonly tasks: Signal<readonly Task[]> = this.tasksState.asReadonly();
  /** Sumarul curent, cu următoarele trei sarcini deschise. */
  readonly summary: Signal<TaskSummaryView | null> = this.summaryState.asReadonly();
  /** Opțiunile de categorie (nomenclatorul `task_category`) pentru selecte. */
  readonly categories: Signal<readonly Nomenclature[]> = this.categoriesState.asReadonly();
  /** Opțiunile de eveniment pentru selecte, inclusiv varianta Generală. */
  readonly events: Signal<readonly Event[]> = this.eventsState.asReadonly();
  /** `true` în timpul unei încărcări. */
  readonly loading: Signal<boolean> = this.loadingState.asReadonly();
  /** Mesajul de eroare în română, sau `null`. */
  readonly error: Signal<string | null> = this.errorState.asReadonly();

  /** Textul căutat curent. */
  readonly search: Signal<string> = this.searchState.asReadonly();
  /** Filtrul de categorie curent. */
  readonly categoryFilter: Signal<number | null> = this.categoryFilterState.asReadonly();
  /** Starea curentă a filtrului. */
  readonly status: Signal<TaskStatusFilter> = this.statusFilterState.asReadonly();
  /** `true` când se afișează doar restanțele. */
  readonly onlyOverdue: Signal<boolean> = this.onlyOverdueState.asReadonly();
  /** Tipul de grupare curent. */
  readonly grouping: Signal<TaskGrouping> = this.groupingState.asReadonly();
  /** Criteriul de sortare curent. */
  readonly sort: Signal<string> = this.sortState.asReadonly();

  /** Vederea grupată după criteriul curent (scadență sau categorie). */
  readonly groupedView: Signal<readonly TaskGroup[]> = computed<readonly TaskGroup[]>(() => {
    const tasks: readonly Task[] = this.tasksState();
    const categories: readonly Nomenclature[] = this.categoriesState();
    const now: Date = this.clock();
    return this.groupingState() === 'category'
      ? this.buildCategoryGroups(tasks, categories, now)
      : this.buildDueGroups(tasks, now);
  });

  /** Schimbă textul căutat și reîncarcă. */
  setSearch(value: string): Promise<void> {
    this.searchState.set(value);
    return this.load();
  }

  /** Schimbă filtrul de categorie și reîncarcă. */
  setCategoryFilter(value: number | null): Promise<void> {
    this.categoryFilterState.set(value);
    return this.load();
  }

  /** Schimbă starea filtrului și reîncarcă. */
  setStatus(value: TaskStatusFilter): Promise<void> {
    this.statusFilterState.set(value);
    return this.load();
  }

  /** Schimbă filtrul pentru restanțe și reîncarcă. */
  setOnlyOverdue(value: boolean): Promise<void> {
    this.onlyOverdueState.set(value);
    return this.load();
  }

  /** Schimbă tipul de grupare, fără reîncărcare. */
  setGrouping(value: TaskGrouping): void {
    this.groupingState.set(value);
  }

  /** Schimbă criteriul de sortare și reîncarcă. */
  setSort(value: string): Promise<void> {
    this.sortState.set(value);
    return this.load();
  }

  /**
   * Citește sarcinile (filtrate după evenimentul selectat și filtrele curente),
   * evenimentele, categoriile de sarcină și sumarul.
   */
  async load(): Promise<void> {
    const token: number = ++this.loadToken;
    this.loadingState.set(true);
    this.errorState.set(null);
    try {
      const filter: TaskFilter = this.currentFilter();
      const [tasks, events, categories, summary] = await Promise.all([
        this.api.tasksList(filter),
        this.api.eventsList(),
        this.api.nomenclatureList(TASK_NOMENCLATURE_KINDS.category),
        this.api.tasksSummary(this.eventContext.selectedId()),
      ]);
      if (token !== this.loadToken) {
        return;
      }
      this.tasksState.set(tasks);
      this.eventsState.set(events);
      this.categoriesState.set(categories);
      this.summaryState.set(summary);
    } catch (cause) {
      if (token === this.loadToken) {
        this.errorState.set(appErrorMessage(cause, this.i18n.dict()));
      }
    } finally {
      if (token === this.loadToken) {
        this.loadingState.set(false);
      }
    }
  }

  /** Creează o sarcină și reîncarcă. */
  async createTask(input: NewTask): Promise<void> {
    await this.mutate(() => this.api.tasksCreate(input));
  }

  /** Modifică parțial o sarcină și reîncarcă. */
  async updateTask(id: number, patch: TaskPatch): Promise<void> {
    await this.mutate(() => this.api.tasksUpdate(id, patch));
  }

  /**
   * Comută finalizarea unei sarcini cu actualizare optimistă; la eroare
   * revine la starea anterioară și propagă eroarea către pagină.
   */
  async toggleDone(id: number, done: boolean): Promise<void> {
    const previous: readonly Task[] = this.tasksState();
    this.tasksState.set(
      previous.map((task: Task) =>
        task.id === id
          ? { ...task, done, doneOn: done ? task.doneOn ?? this.todayIso() : null }
          : task,
      ),
    );
    try {
      await this.api.tasksToggleDone(id, done);
      await this.load();
    } catch (cause) {
      this.tasksState.set(previous);
      throw cause;
    }
  }

  /**
   * Șterge logic sarcinile și afișează o notificare cu acțiune de anulare
   * care le restaurează. Erorile se propagă către pagină.
   */
  async softDelete(ids: readonly number[]): Promise<void> {
    if (ids.length === 0) {
      return;
    }
    if (ids.length === 1) {
      await this.api.tasksSoftDelete(ids[0]);
    } else {
      await this.api.tasksBulkSoftDelete([...ids]);
    }
    await this.load();
    const targets: readonly number[] = [...ids];
    this.toast.undo(RO_DELETE, () => {
      void this.restore(targets).catch((cause: unknown) =>
        this.toast.error(appErrorMessage(cause, this.i18n.dict())),
      );
    });
  }

  /** Restaurează sarcinile șterse și reîncarcă. */
  async restore(ids: readonly number[]): Promise<void> {
    await this.mutate(async () => {
      for (const id of ids) {
        await this.api.tasksRestore(id);
      }
    });
  }

  /** Marchează sau demontează finalizarea sarcinilor selectate și reîncarcă. */
  async bulkMarkDone(ids: readonly number[], done: boolean): Promise<void> {
    await this.mutate(() => this.api.tasksBulkMarkDone([...ids], done));
  }

  /** Filtrul cererii curente, inclusiv evenimentul selectat. */
  private currentFilter(): TaskFilter {
    return {
      eventId: this.eventContext.selectedId(),
      search: this.searchState().trim() || null,
      categoryId: this.categoryFilterState(),
      status: this.statusFilterState(),
      onlyOverdue: this.onlyOverdueState() || null,
      sort: this.sortState(),
    };
  }

  /** Rulează o operație de scriere, reîncarcă la succes și propagă erorile. */
  private async mutate(action: () => Promise<unknown>): Promise<void> {
    await action();
    await this.load();
  }

  /** Grupează sarcinile pe bucketuri de scadență, în ordinea afișată. */
  private buildDueGroups(tasks: readonly Task[], now: Date): readonly TaskGroup[] {
    const buckets: Record<TaskDueBucketKey, Task[]> = {
      overdue: [],
      thisWeek: [],
      thisMonth: [],
      later: [],
      noDue: [],
      done: [],
    };
    for (const task of tasks) {
      buckets[this.bucketKeyOf(task, now)].push(task);
    }
    const order: readonly TaskDueBucketKey[] = [
      'overdue',
      'thisWeek',
      'thisMonth',
      'later',
      'noDue',
      'done',
    ];
    const groups: TaskGroup[] = [];
    for (const key of order) {
      const rows: readonly Task[] = buckets[key];
      if (rows.length === 0) {
        continue;
      }
      groups.push({
        bucket: key,
        label: this.i18n.dict().tasks.bucket[key],
        rows: rows
          .map((task: Task) => this.toRow(task))
          .sort((a: TaskRow, b: TaskRow) => this.compareRows(a, b, now)),
      });
    }
    return groups;
  }

  /** Grupează sarcinile pe categorii, cu grupul fără categorie la final. */
  private buildCategoryGroups(
    tasks: readonly Task[],
    categories: readonly Nomenclature[],
    now: Date,
  ): readonly TaskGroup[] {
    const groups: TaskGroup[] = [];
    const claimed = new Set<number>();
    for (const category of categories) {
      const rows: readonly Task[] = tasks.filter(
        (task: Task) => task.categoryId === category.id && !task.done,
      );
      for (const row of rows) {
        claimed.add(row.id);
      }
      if (rows.length === 0) {
        continue;
      }
      groups.push({
        bucket: null,
        label: category.label,
        rows: rows
          .map((task: Task) => this.toRow(task))
          .sort((a: TaskRow, b: TaskRow) => this.compareRows(a, b, now)),
      });
    }
    const rest: readonly Task[] = tasks.filter(
      (task: Task) => !task.done && !claimed.has(task.id),
    );
    if (rest.length > 0) {
      groups.push({
        bucket: null,
        label: NO_CATEGORY_LABEL,
        rows: rest
          .map((task: Task) => this.toRow(task))
          .sort((a: TaskRow, b: TaskRow) => this.compareRows(a, b, now)),
      });
    }
    const done: readonly Task[] = tasks.filter((task: Task) => task.done);
    if (done.length > 0) {
      groups.push({
        bucket: null,
        label: DONE_GROUP_LABEL,
        rows: done
          .map((task: Task) => this.toRow(task))
          .sort((a: TaskRow, b: TaskRow) => this.compareRows(a, b, now)),
      });
    }
    return groups;
  }

  /** Determină cheia bucket-ului de scadență pentru o sarcină. */
  private bucketKeyOf(task: Task, now: Date): TaskDueBucketKey {
    if (task.done) {
      return 'done';
    }
    const today: Date = this.startOfDay(now);
    if (task.dueOn === null) {
      return 'noDue';
    }
    const due: number = this.diffInDays(today, task.dueOn);
    if (due < 0) {
      return 'overdue';
    }
    if (due <= 7) {
      return 'thisWeek';
    }
    if (due <= 30) {
      return 'thisMonth';
    }
    return 'later';
  }

  /** Transformă o sarcină într-un rând cu etichetele derivate. */
  private toRow(task: Task): TaskRow {
    const category: Nomenclature | undefined = this.categoriesState().find(
      (value: Nomenclature) => value.id === task.categoryId,
    );
    return {
      task,
      dueText: formatTaskDue(task.dueOn),
      doneText: formatTaskDone(task.doneOn),
      categoryLabelKey: category ? category.label : null,
    };
  }

  /** Compară două rânduri după criteriul de sortare curent. */
  private compareRows(a: TaskRow, b: TaskRow, now: Date): number {
    switch (this.sortState()) {
      case 'title':
        return a.task.title.localeCompare(b.task.title, 'ro', { sensitivity: 'base' });
      case 'category':
        return (a.categoryLabelKey ?? '').localeCompare(b.categoryLabelKey ?? '', 'ro', {
          sensitivity: 'base',
        });
      default: {
        const da: number = this.sortableDue(a.task, now);
        const db: number = this.sortableDue(b.task, now);
        if (da !== db) {
          return da - db;
        }
        return a.task.title.localeCompare(b.task.title, 'ro', { sensitivity: 'base' });
      }
    }
  }

  /** Cheia de sortare după scadență: fără termen la final. */
  private sortableDue(task: Task, now: Date): number {
    if (task.dueOn === null) {
      return Number.POSITIVE_INFINITY;
    }
    return this.diffInDays(this.startOfDay(now), task.dueOn);
  }

  /** Diferența în zile între începutul zilei curente și o dată ISO. */
  private diffInDays(today: Date, dueOn: string): number {
    const target: Date | null = parseIsoDate(dueOn);
    if (!target) {
      return Number.POSITIVE_INFINITY;
    }
    const due: Date = new Date(target.getFullYear(), target.getMonth(), target.getDate());
    return Math.round((due.getTime() - today.getTime()) / 86_400_000);
  }

  /** Începutul zilei curente, la miezul nopții local. */
  private startOfDay(date: Date): Date {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate());
  }

  /** Data de azi în format ISO, pentru finalizarea optimistă. */
  private todayIso(): string {
    const now: Date = this.clock();
    return toIsoDate(new Date(now.getFullYear(), now.getMonth(), now.getDate()));
  }
}

/** Formatează scadența unei sarcini; `—` când lipsește. */
export function formatTaskDue(dueOn: string | null): string {
  return dueOn === null ? '—' : formatDate(dueOn);
}

/** Formatează data finalizării unei sarcini; `—` când lipsește. */
export function formatTaskDone(doneOn: string | null): string {
  return doneOn === null ? '—' : formatDate(doneOn);
}

/**
 * Numărul de luni întregi înainte de eveniment pentru o scadență; `null`
 * când nu este cazul (fără date, scadență după eveniment sau în aceeași lună).
 */
export function monthsBeforeEvent(eventDate: string | null, dueOn: string | null): number | null {
  const event: Date | null = parseIsoDate(eventDate);
  const due: Date | null = parseIsoDate(dueOn);
  if (!event || !due) {
    return null;
  }
  const eventDay: Date = new Date(event.getFullYear(), event.getMonth(), event.getDate());
  const dueDay: Date = new Date(due.getFullYear(), due.getMonth(), due.getDate());
  if (dueDay.getTime() >= eventDay.getTime()) {
    return null;
  }
  let months: number =
    (event.getFullYear() - due.getFullYear()) * 12 + (event.getMonth() - due.getMonth());
  // Scadența în aceeași zi a lunii nu mai ține o lună întreagă.
  if (due.getDate() > event.getDate()) {
    months -= 1;
  }
  return months > 0 ? months : null;
}

/** Textul notificării de ștergere cu acțiune de anulare. */
const RO_DELETE = 'Sarcina a fost ștearsă.';