import { TestBed } from '@angular/core/testing';

import { ApiService } from './api.service';
import { TasksStore, monthsBeforeEvent, TASK_CLOCK } from './tasks.store';
import { EventContextService } from './services/event-context.service';
import { ToastService } from './services/toast.service';
import { Nomenclature, Task, TaskFilter, TaskSummary } from './models';
import { taskFixture } from '../shared/testing/fixtures';

interface ApiMock {
  tasksList: ReturnType<typeof vi.fn>;
  tasksCreate: ReturnType<typeof vi.fn>;
  tasksUpdate: ReturnType<typeof vi.fn>;
  tasksToggleDone: ReturnType<typeof vi.fn>;
  tasksSoftDelete: ReturnType<typeof vi.fn>;
  tasksRestore: ReturnType<typeof vi.fn>;
  tasksBulkSoftDelete: ReturnType<typeof vi.fn>;
  tasksBulkMarkDone: ReturnType<typeof vi.fn>;
  tasksSummary: ReturnType<typeof vi.fn>;
  eventsList: ReturnType<typeof vi.fn>;
  settingsGet: ReturnType<typeof vi.fn>;
  settingsSet: ReturnType<typeof vi.fn>;
  nomenclatureList: ReturnType<typeof vi.fn>;
}

interface ToastMock {
  undo: ReturnType<typeof vi.fn>;
  success: ReturnType<typeof vi.fn>;
  error: ReturnType<typeof vi.fn>;
}

/** Creează o valoare de nomenclator de test. */
function nom(id: number, label: string): Nomenclature {
  return {
    id,
    kind: 'task_category',
    code: `code-${id}`,
    label,
    color: null,
    sortOrder: id,
    isSystem: true,
    deletedAt: null,
    usageCount: 0,
  };
}

/** Găsește argumentul `filter` al ultimei apelări `tasks_list`. */
function lastFilter(api: ApiMock): TaskFilter {
  const calls: unknown[][] = api.tasksList.mock.calls;
  return calls[calls.length - 1]?.[0] as TaskFilter;
}

/** Sumarul gol folosit de mock. */
function emptySummary(): TaskSummary {
  return { open: 0, overdue: 0, done: 0, dueNext7Days: 0, upcoming: [] };
}

describe('TasksStore', () => {
  let api: ApiMock;
  let toast: ToastMock;
  let context: EventContextService;
  let store: TasksStore;
  const clock: { now: Date } = { now: new Date(2026, 10, 30) };

  /** Fixează ceasul la o zi cunoscută pentru testele de bucket. */
  function freezeClock(iso: string): void {
    const [year, month, day]: number[] = iso.split('-').map(Number);
    clock.now = new Date(year, month - 1, day);
  }

  beforeEach(() => {
    localStorage.clear();
    clock.now = new Date(2026, 10, 30);
    api = {
      tasksList: vi.fn().mockResolvedValue([]),
      tasksCreate: vi.fn().mockResolvedValue(taskFixture({ id: 99 })),
      tasksUpdate: vi.fn().mockResolvedValue(taskFixture({ id: 1 })),
      tasksToggleDone: vi.fn().mockResolvedValue(taskFixture({ id: 1, doneOn: '2026-11-30' })),
      tasksSoftDelete: vi.fn().mockResolvedValue(undefined),
      tasksRestore: vi.fn().mockResolvedValue(undefined),
      tasksBulkSoftDelete: vi.fn().mockResolvedValue(undefined),
      tasksBulkMarkDone: vi.fn().mockResolvedValue([]),
      tasksSummary: vi.fn().mockResolvedValue(emptySummary()),
      eventsList: vi.fn().mockResolvedValue([
        { id: 1, name: 'Cununie', date: '2027-09-24', location: null, isEstimated: true },
      ]),
      settingsGet: vi.fn().mockResolvedValue(null),
      settingsSet: vi.fn().mockResolvedValue(undefined),
      nomenclatureList: vi.fn().mockResolvedValue([]),
    };
    toast = { undo: vi.fn(), success: vi.fn(), error: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        { provide: ApiService, useValue: api },
        { provide: ToastService, useValue: toast },
        { provide: TASK_CLOCK, useValue: () => clock.now },
      ],
    });
    context = TestBed.inject(EventContextService);
    store = TestBed.inject(TasksStore);
  });

  it('grupează pe scadență în bucketuri, în ordinea cerută', async () => {
    freezeClock('2026-11-30');
    api.tasksList.mockResolvedValue([
      taskFixture({ id: 1, dueOn: '2026-11-20' }),
      taskFixture({ id: 2, dueOn: '2026-12-03' }),
      taskFixture({ id: 3, dueOn: '2026-12-08' }),
      taskFixture({ id: 4, dueOn: '2027-03-10' }),
      taskFixture({ id: 5, dueOn: null }),
      taskFixture({ id: 6, dueOn: '2026-11-01', doneOn: '2026-11-02' }),
    ]);
    await store.load();

    const groups = store.groupedView();
    expect(groups.map((group) => group.bucket)).toEqual([
      'overdue',
      'thisWeek',
      'thisMonth',
      'later',
      'noDue',
      'done',
    ]);
    expect(groups[0]?.rows.map((row) => row.task.id)).toEqual([1]);
    expect(groups[1]?.rows.map((row) => row.task.id)).toEqual([2]);
    expect(groups[2]?.rows.map((row) => row.task.id)).toEqual([3]);
    expect(groups[3]?.rows.map((row) => row.task.id)).toEqual([4]);
    expect(groups[4]?.rows.map((row) => row.task.id)).toEqual([5]);
    expect(groups[5]?.rows.map((row) => row.task.id)).toEqual([6]);
  });

  it('trasează limitele de bucket: azi nu e restant, săptămâna include azi și +7', async () => {
    freezeClock('2026-11-30');
    api.tasksList.mockResolvedValue([
      taskFixture({ id: 1, dueOn: '2026-11-30' }),
      taskFixture({ id: 2, dueOn: '2026-12-07' }),
      taskFixture({ id: 3, dueOn: '2026-11-29' }),
    ]);
    await store.load();

    const groups = store.groupedView();
    const byId = new Map<number, string | null>();
    for (const group of groups) {
      for (const row of group.rows) {
        byId.set(row.task.id, group.bucket);
      }
    }
    expect(byId.get(1)).toBe('thisWeek');
    expect(byId.get(2)).toBe('thisWeek');
    expect(byId.get(3)).toBe('overdue');
  });

  it('grupează pe categorii, cu fără categorie și finalizate la final', async () => {
    freezeClock('2026-11-30');
    api.nomenclatureList.mockResolvedValue([nom(1, 'Locație'), nom(2, 'Meniu')]);
    api.tasksList.mockResolvedValue([
      taskFixture({ id: 1, categoryId: 2 }),
      taskFixture({ id: 2, categoryId: 1 }),
      taskFixture({ id: 3, categoryId: 7 }),
      taskFixture({ id: 4, categoryId: 1, doneOn: '2026-11-10' }),
    ]);
    store.setGrouping('category');
    await store.load();

    const groups = store.groupedView();
    expect(groups.map((group) => group.label)).toEqual([
      'Locație',
      'Meniu',
      'Fără categorie',
      'Finalizate',
    ]);
    expect(groups[0]?.rows.map((row) => row.task.id)).toEqual([2]);
    expect(groups[1]?.rows.map((row) => row.task.id)).toEqual([1]);
    expect(groups[2]?.rows.map((row) => row.task.id)).toEqual([3]);
    expect(groups[3]?.rows.map((row) => row.task.id)).toEqual([4]);
  });

  it('expune categoriile și evenimentele pentru selectele dialogului', async () => {
    api.nomenclatureList.mockResolvedValue([nom(1, 'Locație'), nom(2, 'Meniu')]);
    await store.load();

    expect(store.categories().map((value) => value.label)).toEqual(['Locație', 'Meniu']);
    expect(store.events().map((value) => value.id)).toEqual([1]);
  });

  it('trimite filtrele curente către listare', async () => {
    await store.setSearch('flori');
    await store.setCategoryFilter(3);
    await store.setStatus('done');
    await store.setOnlyOverdue(true);
    await store.setSort('title');

    expect(lastFilter(api)).toEqual({
      eventId: null,
      search: 'flori',
      categoryId: 3,
      status: 'done',
      onlyOverdue: true,
      sort: 'title',
    });
  });

  it('adaugă evenimentul selectat la filtru, iar toate evenimentele renunță la el', async () => {
    await context.load();
    context.select(1);
    await store.load();
    expect(lastFilter(api).eventId).toBe(1);

    context.clear();
    await store.load();
    expect(lastFilter(api).eventId).toBeNull();
  });

  it('actualizează optimist finalizarea și revine la eroare', async () => {
    api.tasksList.mockResolvedValue([taskFixture({ id: 1 })]);
    await store.load();
    expect(store.tasks()[0]?.done).toBe(false);

    api.tasksToggleDone.mockRejectedValue(new Error('eșec'));
    await expect(store.toggleDone(1, true)).rejects.toThrow('eșec');
    expect(store.tasks()[0]?.done).toBe(false);

    api.tasksToggleDone.mockResolvedValue(taskFixture({ id: 1, doneOn: '2026-11-30' }));
    await store.toggleDone(1, true);
    expect(api.tasksToggleDone).toHaveBeenCalledWith(1, true);
  });

  it('șterge și restaurează prin acțiunea de anulare a notificării', async () => {
    api.tasksList.mockResolvedValue([taskFixture({ id: 1 }), taskFixture({ id: 2 })]);
    await store.load();

    await store.softDelete([1]);
    expect(api.tasksSoftDelete).toHaveBeenCalledWith(1);
    const onUndo: () => void = toast.undo.mock.calls[0]?.[1] as () => void;
    onUndo();
    await vi.waitFor(() => expect(api.tasksRestore).toHaveBeenCalledWith(1));

    await store.softDelete([1, 2]);
    expect(api.tasksBulkSoftDelete).toHaveBeenCalledWith([1, 2]);
  });

  it('marchează în bloc sarcinile ca finalizate', async () => {
    await store.load();
    await store.bulkMarkDone([1, 2], true);
    expect(api.tasksBulkMarkDone).toHaveBeenCalledWith([1, 2], true);
  });

  it('expune sumarul cu următoarele trei sarcini deschise', async () => {
    const summary: TaskSummary = {
      open: 4,
      overdue: 1,
      done: 2,
      dueNext7Days: 3,
      upcoming: [taskFixture({ id: 1 }), taskFixture({ id: 2 }), taskFixture({ id: 3 })],
    };
    api.tasksSummary.mockResolvedValue(summary);
    await store.load();

    expect(store.summary()?.open).toBe(4);
    expect(store.summary()?.dueNext7Days).toBe(3);
    expect(store.summary()?.upcoming).toHaveLength(3);
  });

  it('măsoară erorile de backend în mesaje românești', async () => {
    api.tasksList.mockRejectedValue({ kind: 'not_found', message: 'x' });
    await store.load();
    expect(store.error()).toBe('Elementul cerut nu a fost găsit.');
  });
});

describe('monthsBeforeEvent', () => {
  it('calculează lunile întregi înainte de eveniment', () => {
    expect(monthsBeforeEvent('2027-09-24', '2027-06-24')).toBe(3);
    expect(monthsBeforeEvent('2027-09-24', '2027-01-10')).toBe(8);
  });

  it('întoarce null când nu este cazul', () => {
    expect(monthsBeforeEvent(null, '2027-01-10')).toBeNull();
    expect(monthsBeforeEvent('2027-09-24', null)).toBeNull();
    expect(monthsBeforeEvent('2027-09-24', '2027-09-24')).toBeNull();
    expect(monthsBeforeEvent('2027-09-24', '2027-10-01')).toBeNull();
    expect(monthsBeforeEvent('2027-09-24', '2027-09-10')).toBeNull();
  });
});