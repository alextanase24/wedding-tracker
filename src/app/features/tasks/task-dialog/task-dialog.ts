import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
  Signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DatePicker } from 'primeng/datepicker';
import { Select } from 'primeng/select';

import { appErrorMessage } from '../../../core/app-error';
import { Dict } from '../../../core/i18n/dict';
import { I18nService } from '../../../core/i18n/i18n.service';
import { Event, NewTask, Task, TaskPatch } from '../../../core/models';
import { EventContextService } from '../../../core/services/event-context.service';
import { ToastService } from '../../../core/services/toast.service';
import { UnsavedChangesService } from '../../../core/services/unsaved-changes.service';
import { TasksStore } from '../../../core/tasks.store';
import {
  MAX_TASK_NOTES_LENGTH,
  MAX_TASK_TITLE_LENGTH,
} from '../../../core/validation-limits';
import { trimOrNull } from '../../../shared/util/text.util';
import { parseIsoDate, toIsoDate } from '../../../shared/util/date.util';
import {
  DialogRef,
  FormDialog,
  injectDialogData,
  injectDialogRef,
} from '../../../shared/dialog/dialog-ref';
import { Field } from '../../../shared/ui/field/field';

/** Datele foii de sarcină: sarcina editată (sau `null` la creare) și evenimentul implicit. */
export interface TaskDialogData {
  /** Sarcina editată; `null` la creare. */
  readonly task: Task | null;
  /** Evenimentul implicit la creare; `null` înseamnă General. */
  readonly defaultEventId: number | null;
}

/** Valoarea salvată a formularului de sarcină (payload-ul promisiunii). */
export interface TaskFormValue {
  /** Identificatorul sarcinii editate; `null` la creare. */
  readonly id: number | null;
  /** Titlul. */
  readonly title: string;
  /** Categoria. */
  readonly categoryId: number | null;
  /** Evenimentul; `null` pentru General. */
  readonly eventId: number | null;
  /** Scadența, ISO; șir gol când lipsește. */
  readonly dueOn: string;
  /** Notele. */
  readonly notes: string;
}

/** Valoarea implicită a formularului, folosită la creare. */
const EMPTY_FORM: TaskFormValue = {
  id: null,
  title: '',
  categoryId: null,
  eventId: null,
  dueOn: '',
  notes: '',
};

/** Conținutul foii de creare/editare sarcină; validarea, persistența și închiderea stau aici. */
@Component({
  selector: 'app-task-dialog',
  imports: [FormsModule, DatePicker, Field, Select],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './task-dialog.html',
  styleUrl: './task-dialog.css',
})
export class TaskDialog implements FormDialog {
  private readonly i18n: I18nService = inject(I18nService);
  private readonly store: TasksStore = inject(TasksStore);
  private readonly eventContext: EventContextService = inject(EventContextService);
  private readonly toast: ToastService = inject(ToastService);
  private readonly unsaved: UnsavedChangesService = inject(UnsavedChangesService);
  private readonly ref: DialogRef<TaskFormValue> = injectDialogRef<TaskFormValue>();
  private readonly data: TaskDialogData = injectDialogData<TaskDialogData>() ?? {
    task: null,
    defaultEventId: null,
  };

  protected get ro(): Dict {
    return this.i18n.dict();
  }

  /** Starea formularului foii. */
  protected readonly form = signal<TaskFormValue>({ ...EMPTY_FORM });
  /** Mesajul de validare afișat sub titlu. */
  protected readonly error = signal<string>('');
  /** Limitele de lungime, sincronă cu backend-ul. */
  protected readonly maxTitle: number = MAX_TASK_TITLE_LENGTH;
  protected readonly maxNotes: number = MAX_TASK_NOTES_LENGTH;

  /** `true` cât timp formularul are titlu. */
  readonly valid = computed<boolean>(() => this.form().title.trim().length > 0);

  /** Opțiunile de categorie pentru selectoare; store-ul nu le expune încă. */
  protected readonly categoryOptions: Signal<readonly SelectOption[]> = computed(() => []);

  /** Opțiunile de eveniment, cu intrarea General (valoare `null`) la final. */
  protected readonly eventOptions: Signal<readonly SelectOption[]> = computed(() => {
    const options: SelectOption[] = this.eventContext.events().map((event: Event) => ({
      value: event.id,
      label: event.name,
    }));
    options.push({ value: null, label: this.ro.tasks.generalLabel });
    return options;
  });

  /** Scadența ca `Date`, pentru calendar. */
  protected readonly dueDate = computed<Date | null>(() => parseIsoDate(this.form().dueOn));

  /** Serializează data aleasă în calendar ca ISO. */
  protected readonly toIsoDate = toIsoDate;

  private saving = false;

  constructor() {
    const task: Task | null = this.data.task;
    if (task === null) {
      this.form.set({ ...EMPTY_FORM, eventId: this.data.defaultEventId });
    } else {
      this.form.set({
        id: task.id,
        title: task.title,
        categoryId: task.categoryId,
        eventId: task.eventId,
        dueOn: task.dueOn ?? '',
        notes: task.notes ?? '',
      });
    }
    this.unsaved.markClean();
  }

  /** Actualizează un câmp al formularului și marchează starea „modificat”. */
  protected patchForm(patch: Partial<TaskFormValue>): void {
    this.form.update((current: TaskFormValue) => ({ ...current, ...patch }));
    this.unsaved.markDirty();
  }

  /** Extrage valoarea dintr-un eveniment de input. */
  protected asInput(event: globalThis.Event): string {
    return (event.target as HTMLInputElement).value;
  }

  /** Validează și salvează; închide doar la submit valid. */
  async submit(): Promise<void> {
    if (this.saving) {
      return;
    }
    this.saving = true;
    const current: TaskFormValue = this.form();
    const title: string = current.title.trim();
    if (title.length === 0) {
      this.error.set(this.ro.tasks.titleRequired);
      this.saving = false;
      return;
    }
    this.error.set('');
    const dueOn: string | null = trimOrNull(current.dueOn);
    try {
      if (current.id === null) {
        const input: NewTask = {
          title,
          categoryId: current.categoryId,
          eventId: current.eventId,
          dueOn,
          notes: trimOrNull(current.notes),
        };
        await this.store.createTask(input);
        this.toast.success(this.ro.tasks.createdToast);
      } else {
        const patch: TaskPatch = {
          title,
          categoryId: current.categoryId,
          eventId: current.eventId,
          dueOn,
          notes: trimOrNull(current.notes),
        };
        await this.store.updateTask(current.id, patch);
        this.toast.success(this.ro.tasks.updatedToast);
      }
    } catch (cause) {
      // O singură notificare; foaia rămâne deschisă cu datele intacte.
      this.saving = false;
      this.error.set(appErrorMessage(cause, this.ro));
      return;
    }

    this.unsaved.markClean();
    void this.ref.close({ ...this.form(), title, dueOn: dueOn ?? '' });
  }
}

/** O opțiune pentru selectoarele PrimeNG (valoare + etichetă). */
interface SelectOption {
  readonly value: number | null;
  readonly label: string;
}