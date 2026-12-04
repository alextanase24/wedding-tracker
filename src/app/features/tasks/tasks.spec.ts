import { ApplicationRef } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { providePrimeNG } from 'primeng/config';
import { MessageService } from 'primeng/api';
import { DialogService as PrimeDialogService } from 'primeng/dynamicdialog';
import { clearMocks, mockIPC } from '@tauri-apps/api/mocks';

import { ApiService } from '../../core/api.service';
import { Task, TaskSummary } from '../../core/models';
import { TASK_CLOCK, TasksStore } from '../../core/tasks.store';
import { WEDDING_PRESET, THEME_OPTIONS } from '../../core/theme/theme.config';
import { Tasks } from './tasks';

beforeEach(() => {
  mockIPC((): unknown[] => []);
});

afterEach(() => {
  clearMocks();
});

/** Un nomenclator minimal pentru test. */
function category(id: number, label: string): unknown {
  return { id, kind: 'task_category', code: `c${id}`, label, sortOrder: id };
}

/** O sarcină minimală pentru test. */
function task(patch: Partial<Task>): Task {
  return {
    id: 1,
    title: 'Sarcină',
    notes: null,
    categoryId: null,
    eventId: null,
    dueOn: null,
    doneOn: null,
    deletedAt: null,
    createdAt: '2026-01-01',
    updatedAt: '2026-01-01',
    done: false,
    overdue: false,
    ...patch,
  };
}

/** Sumarul minimal pentru test. */
function summary(patch: Partial<TaskSummary>): TaskSummary {
  return { open: 0, overdue: 0, done: 0, dueNext7Days: 0, upcoming: [], ...patch };
}

/** Mock-ul ApiService cu sarcinile date. */
function apiMock(tasks: readonly Task[], total: TaskSummary): Partial<ApiService> {
  return {
    eventsList: vi.fn().mockResolvedValue([]),
    tasksList: vi.fn().mockResolvedValue([...tasks]),
    tasksSummary: vi.fn().mockResolvedValue(total),
    nomenclatureList: vi.fn().mockImplementation((kind: string) =>
      Promise.resolve(kind === 'task_category' ? [category(1, 'Acte')] : []),
    ),
    settingsGet: vi.fn().mockResolvedValue(null),
    settingsSet: vi.fn().mockResolvedValue(undefined),
  };
}

/** Configurează TestBed-ul paginii de sarcini. */
async function provideTasksTestBed(tasks: readonly Task[], total: TaskSummary): Promise<void> {
  await TestBed.configureTestingModule({
    imports: [Tasks],
    providers: [
      provideRouter([]),
      providePrimeNG({ theme: { preset: WEDDING_PRESET, options: THEME_OPTIONS } }),
      PrimeDialogService,
      MessageService,
      { provide: ApiService, useValue: apiMock(tasks, total) },
      { provide: TASK_CLOCK, useValue: () => new Date(2026, 5, 15) },
    ],
  }).compileComponents();
}

describe('Tasks - grupare și progres', () => {
  it('afișează progresul cu aria-valuenow și aria-valuetext', async () => {
    await provideTasksTestBed([], summary({ open: 3, done: 1 }));
    const fixture = TestBed.createComponent(Tasks);
    const store = TestBed.inject(TasksStore);
    await store.load();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const bar = fixture.nativeElement.querySelector('[role="progressbar"]') as HTMLElement;
    expect(bar).toBeTruthy();
    expect(bar.getAttribute('aria-valuenow')).toBe('25');
    expect(bar.getAttribute('aria-valuetext')).toContain('1 din 4 finalizate');
  });

  it('afișează eticheta „Finalizată” lângă titlul tăiat, nu doar stilul', async () => {
    await provideTasksTestBed(
      [task({ id: 7, title: 'Flori', done: true, doneOn: '2026-06-01' })],
      summary({ done: 1 }),
    );
    const fixture = TestBed.createComponent(Tasks);
    const store = TestBed.inject(TasksStore);
    await store.load();
    await store.setStatus('all');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    // Grupul finalizatelor pornește restrâns; îl deschidem ca utilizatorul.
    const toggle = fixture.nativeElement.querySelector(
      '.wt-tasks__group-toggle',
    ) as HTMLButtonElement;
    toggle.click();
    fixture.detectChanges();

    const text: string = fixture.nativeElement.textContent ?? '';
    expect(text).toContain('Flori');
    expect(text).toContain('Finalizată');
  });

  it('grupează sarcinile pe bucketuri de scadență', async () => {
    await provideTasksTestBed(
      [
        task({ id: 1, title: 'Restanță', dueOn: '2026-06-01', overdue: true }),
        task({ id: 2, title: 'Curând', dueOn: '2026-06-18' }),
      ],
      summary({ open: 2, overdue: 1 }),
    );
    const fixture = TestBed.createComponent(Tasks);
    const store = TestBed.inject(TasksStore);
    await store.load();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const headers: string[] = Array.from(
      fixture.nativeElement.querySelectorAll('.wt-tasks__group-name') as NodeListOf<HTMLElement>,
    ).map((el) => el.textContent?.trim() ?? '');
    expect(headers).toEqual(['Restante', 'Săptămâna aceasta']);
  });

  it('afișează starea goală cu un CTA', async () => {
    await provideTasksTestBed([], summary({}));
    const fixture = TestBed.createComponent(Tasks);
    const store = TestBed.inject(TasksStore);
    await store.load();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const cta = fixture.nativeElement.querySelector(
      '.wt-tasks__empty .wt-button--primary',
    ) as HTMLButtonElement;
    expect(cta).toBeTruthy();
    TestBed.inject(ApplicationRef).tick();
  });
});
describe('Tasks - toolbar cu acțiuni inactive până la selecție', () => {
  it('bara separată de selecție dispare, iar acțiunile din toolbar pornesc inactive', async () => {
    await provideTasksTestBed([task({ id: 1, title: 'A' }), task({ id: 2, title: 'B' })], summary({ open: 2 }));
    const fixture = TestBed.createComponent(Tasks);
    const store = TestBed.inject(TasksStore);
    await store.load();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;

    expect(el.querySelector('.wt-tasks__bulk')).toBeNull();
    const toolbar = el.querySelector('.wt-tasks__toolbar') as HTMLElement;
    expect(toolbar).toBeTruthy();
    const done = Array.from(toolbar.querySelectorAll<HTMLButtonElement>('button')).find(
      (b) => (b.textContent ?? '').includes('Finalizează'),
    ) as HTMLButtonElement;
    expect(done.disabled).toBe(true);
    const del = Array.from(toolbar.querySelectorAll<HTMLButtonElement>('button')).find(
      (b) => (b.textContent ?? '').includes('Șterge'),
    ) as HTMLButtonElement;
    expect(del.disabled).toBe(true);
    const deselect = toolbar.querySelector('.wt-iconbtn') as HTMLButtonElement;
    expect(deselect.disabled).toBe(true);
    expect(el.querySelector('.wt-tasks__count')).toBeNull();

    const component = fixture.componentInstance as unknown as {
      toggleSelection: (id: number, checked: boolean) => void;
    };
    component.toggleSelection(1, true);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(done.disabled).toBe(false);
    expect(del.disabled).toBe(false);
    expect(deselect.disabled).toBe(false);
    const count = el.querySelector('.wt-tasks__count') as HTMLElement;
    expect(count.textContent?.trim()).toBe('1 selectate');

    component.toggleSelection(1, false);
    fixture.detectChanges();
    expect(el.querySelector('.wt-tasks__count')).toBeNull();
  });
});
describe('Tasks - paginare', () => {
  interface TasksPaged {
    onPage(event: { first: number; rows: number }): void;
    onSearch(value: string): void;
    pageFirst(): number;
  }

  /** Montează pagina cu 12 sarcini fără scadență. */
  async function providePagedTasks(): Promise<{
    fixture: ComponentFixture<Tasks>;
    component: TasksPaged;
  }> {
    const rows: Task[] = [];
    for (let i = 1; i <= 12; i += 1) {
      rows.push(task({ id: i, title: `Sarcină ${String(i).padStart(2, '0')}` }));
    }
    await provideTasksTestBed(rows, summary({ open: 12 }));
    const fixture = TestBed.createComponent(Tasks);
    const store = TestBed.inject(TasksStore);
    await store.load();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return { fixture, component: fixture.componentInstance as unknown as TasksPaged };
  }

  /** Textele titlurilor vizibile, în ordinea DOM. */
  function visibleTitles(el: HTMLElement): string[] {
    return Array.from(
      el.querySelectorAll('.wt-tasks__name') as NodeListOf<HTMLElement>,
    ).map((node) => node.textContent?.trim() ?? '');
  }

  it('afișează prima pagină cu 10 rânduri și grupul întreg', async () => {
    const { fixture } = await providePagedTasks();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelectorAll('.wt-tasks__row').length).toBe(10);
    const counts: string[] = Array.from(
      el.querySelectorAll('.wt-tasks__group-count') as NodeListOf<HTMLElement>,
    ).map((node) => node.textContent?.trim() ?? '');
    expect(counts).toEqual(['10 sarcini']);
    expect(el.querySelector('.wt-tasks__footer p-paginator')).toBeTruthy();
    expect(el.querySelector('.wt-tasks__footer .wt-tasks__range')).toBeTruthy();
  });

  it('pagina 2 arată restul rândurilor, cu grupul reconstruit și colspan corect', async () => {
    const { fixture, component } = await providePagedTasks();
    const el = fixture.nativeElement as HTMLElement;
    component.onPage({ first: 10, rows: 10 });
    fixture.detectChanges();

    expect(visibleTitles(el)).toEqual(['Sarcină 11', 'Sarcină 12']);
    const counts: string[] = Array.from(
      el.querySelectorAll('.wt-tasks__group-count') as NodeListOf<HTMLElement>,
    ).map((node) => node.textContent?.trim() ?? '');
    expect(counts).toEqual(['2 sarcini']);
    const head = el.querySelector('.wt-tasks__group-head td') as HTMLElement;
    expect(head.getAttribute('colspan')).toBe('4');
  });

  it('căutarea revine la prima pagină', async () => {
    const { fixture, component } = await providePagedTasks();
    component.onPage({ first: 10, rows: 10 });
    fixture.detectChanges();
    expect(component.pageFirst()).toBe(10);

    component.onSearch('Sarcină 01');
    fixture.detectChanges();
    expect(component.pageFirst()).toBe(0);
    const el = fixture.nativeElement as HTMLElement;
    expect(visibleTitles(el)).toContain('Sarcină 01');
  });
});
