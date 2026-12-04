import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Checkbox } from 'primeng/checkbox';
import { DatePicker } from 'primeng/datepicker';
import { InputText } from 'primeng/inputtext';

import { ApiService } from '../../core/api.service';
import { appErrorMessage } from '../../core/app-error';
import { Dict } from '../../core/i18n/dict';
import { I18nService } from '../../core/i18n/i18n.service';
import { Event, EventPatch, NewEvent } from '../../core/models';
import { EventContextService } from '../../core/services/event-context.service';
import { ToastService } from '../../core/services/toast.service';
import { UnsavedChangesService } from '../../core/services/unsaved-changes.service';
import { parseIsoDate, toIsoDate as toIsoDateString } from '../util/date.util';
import { trimOrNull } from '../util/text.util';
import { DialogRef, FormDialog, injectDialogData, injectDialogRef } from '../dialog/dialog-ref';
import { Field } from '../ui/field/field';

/** Datele foii de eveniment: evenimentul editat, sau `null` la creare. */
export interface EventDialogData {
  /** Evenimentul editat; `null` la creare. */
  readonly event: Event | null;
}

/** Valoarea trimisă de formularul de eveniment la salvare. */
export interface EventFormValue {
  readonly name: string;
  /** Data în format `yyyy-MM-dd`, sau `''` când lipsește. */
  readonly date: string;
  readonly location: string;
  readonly isEstimated: boolean;
}

/** Starea internă a formularului, cu identificatorul evenimentului editat. */
interface DialogFormState extends EventFormValue {
  readonly id: number | null;
}

/** Valoarea implicită a formularului, folosită la creare. */
const EMPTY_FORM: DialogFormState = {
  id: null,
  name: '',
  date: '',
  location: '',
  isEstimated: false,
};

/** Conținutul partajat de creare/editare eveniment; validarea și persistența stau aici. */
@Component({
  selector: 'app-event-dialog',
  imports: [FormsModule, Checkbox, DatePicker, InputText, Field],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './event-dialog.css',
  template: `
    <div class="wt-event-dialog__form">
      <wt-field [label]="ro.events.nameLabel" forId="wt-e-name">
        <input
          id="wt-e-name"
          type="text"
          class="wt-input"
          pInputText
          maxlength="80"
          [value]="form().name"
          [attr.aria-invalid]="nameError() !== ''"
          [attr.aria-describedby]="nameError() ? 'wt-e-name-error' : null"
          (input)="patchForm({ name: asInput($event) })"
        />
      </wt-field>
      @if (nameError(); as message) {
        <p id="wt-e-name-error" class="wt-event-dialog__error" role="alert">
          <i class="pi pi-exclamation-circle" aria-hidden="true"></i>
          {{ message }}
        </p>
      }

      <wt-field [label]="ro.events.dateLabel" forId="wt-e-date" variant="stacked">
        <p-datepicker
          inputId="wt-e-date"
          dateFormat="dd.mm.yy"
          [placeholder]="ro.events.datePlaceholder"
          [fluid]="true"
          [ngModel]="displayDate()"
          (ngModelChange)="patchForm({ date: toIsoDate($event) })"
          (onInput)="onDateInput($event)"
        ></p-datepicker>
      </wt-field>
      @if (dateError(); as message) {
        <p id="wt-e-date-error" class="wt-event-dialog__error" role="alert">
          <i class="pi pi-exclamation-circle" aria-hidden="true"></i>
          {{ message }}
        </p>
      }
      <label class="wt-event-dialog__estimated">
        <p-checkbox
          [binary]="true"
          [ngModel]="form().isEstimated"
          (ngModelChange)="patchForm({ isEstimated: $event })"
          [inputId]="'wt-e-estimated'"
          [ariaLabel]="ro.events.dateEstimated"
        ></p-checkbox>
        <span>{{ ro.events.dateEstimated }}</span>
      </label>

      <wt-field [label]="ro.events.locationLabel" forId="wt-e-location">
        <input
          id="wt-e-location"
          type="text"
          class="wt-input"
          pInputText
          maxlength="200"
          [value]="form().location"
          (input)="patchForm({ location: asInput($event) })"
        />
      </wt-field>
    </div>
  `,
})
export class EventDialog implements FormDialog {
  private readonly i18n: I18nService = inject(I18nService);
  private readonly api: ApiService = inject(ApiService);
  private readonly eventContext: EventContextService = inject(EventContextService);
  private readonly toast: ToastService = inject(ToastService);
  private readonly unsaved: UnsavedChangesService = inject(UnsavedChangesService);
  private readonly ref: DialogRef<EventFormValue> = injectDialogRef<EventFormValue>();

  /** Evenimentul editat; `null` la creare. */
  private readonly target: Event | null = injectDialogData<EventDialogData>()?.event ?? null;

  protected get ro(): Dict {
    return this.i18n.dict();
  }

  /** Formularul foii. */
  protected readonly form = signal<DialogFormState>(this.fromEvent(this.target));

  /** Mesajul de validare al numelui, afișat sub câmp. */
  protected readonly nameError = signal<string>('');
  /** Mesajul de validare al datei, afișat sub câmp. */
  protected readonly dateError = signal<string>('');

  private saving = false;
  /** Textul brut tastat în selector, ca o dată invalidă să fie semnalată la salvare. */
  private readonly rawDate = signal<string>('');

  constructor() {
    this.unsaved.markClean();
  }

  /** Actualizează un câmp al formularului și marchează starea „modificat”. */
  protected patchForm(patch: Partial<EventFormValue>): void {
    this.form.update((current: DialogFormState) => ({ ...current, ...patch }));
    if (patch.name !== undefined) {
      this.nameError.set('');
    }
    if (patch.date !== undefined) {
      this.dateError.set('');
      if (patch.date !== '') {
        this.rawDate.set('');
      }
    }
    this.unsaved.markDirty();
  }

  /** Reține textul tastat în selector, ca să putem semnala o dată invalidă. */
  protected onDateInput(event: globalThis.Event): void {
    this.rawDate.set(this.asInput(event).trim());
    this.dateError.set('');
  }

  /** Data formularului ca `Date` (memorizată), pentru selectorul de dată. */
  protected readonly displayDate = computed<Date | null>(() => parseIsoDate(this.form().date));

  /** `true` cât timp numele e completat și data tastată e o dată reală sau goală. */
  readonly valid = computed<boolean>(() => {
    const dateInvalid: boolean = this.rawDate() !== '' && this.displayDate() === null;
    return this.form().name.trim().length > 0 && !dateInvalid;
  });

  /** Serializează data aleasă ca ISO. */
  protected toIsoDate(date: Date | null): string {
    return toIsoDateString(date);
  }

  /** Extrage valoarea dintr-un eveniment de input. */
  protected asInput(event: globalThis.Event): string {
    return (event.target as HTMLInputElement).value;
  }

  /** Salvează evenimentul; erorile de validare și cele de backend țin foaia deschisă. */
  async submit(): Promise<void> {
    if (this.saving) {
      return;
    }
    const current: DialogFormState = this.form();
    const name: string = current.name.trim();
    this.nameError.set(name.length === 0 ? this.ro.events.nameRequired : '');
    // Data rămâne opțională, dar un text tastat care nu se poate parsa nu trece ca „fără dată”.
    const dateInvalid: boolean = this.rawDate() !== '' && this.displayDate() === null;
    this.dateError.set(dateInvalid ? this.ro.events.dateInvalid : '');
    if (this.nameError() !== '' || this.dateError() !== '') {
      return;
    }
    this.saving = true;
    const value: EventFormValue = {
      name,
      date: current.date,
      location: current.location,
      isEstimated: current.isEstimated,
    };
    const target: Event | null = this.target;
    try {
      if (target === null) {
        const input: NewEvent = {
          name,
          date: current.date || null,
          location: trimOrNull(current.location),
          isEstimated: current.isEstimated,
        };
        const created: Event = await this.api.eventsCreate(input);
        await this.eventContext.load();
        // Evenimentul proaspăt creat devine cel selectat.
        this.eventContext.select(created.id);
      } else {
        const patch: EventPatch = {
          name,
          date: current.date || null,
          location: trimOrNull(current.location),
          isEstimated: current.isEstimated,
        };
        await this.api.eventsUpdate(target.id, patch);
        await this.eventContext.load();
      }
    } catch (cause) {
      // O singură notificare de eroare; foaia rămâne deschisă cu datele introduse.
      this.saving = false;
      this.toast.error(appErrorMessage(cause, this.ro));
      return;
    }
    this.toast.success(this.ro.events.savedToast);
    this.unsaved.markClean();
    void this.ref.close(value);
  }

  /** Construiește starea formularului pornind de la un eveniment. */
  private fromEvent(event: Event | null): DialogFormState {
    if (event === null) {
      return { ...EMPTY_FORM };
    }
    return {
      id: event.id,
      name: event.name,
      date: event.date ?? '',
      location: event.location ?? '',
      isEstimated: event.isEstimated,
    };
  }
}
