import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DatePicker } from 'primeng/datepicker';
import { InputText } from 'primeng/inputtext';

import { appErrorMessage } from '../../../core/app-error';
import { Dict } from '../../../core/i18n/dict';
import { I18nService } from '../../../core/i18n/i18n.service';
import { ItineraryItem } from '../../../core/models';
import { ItineraryStore } from '../../../core/itinerary.store';
import { ToastService } from '../../../core/services/toast.service';
import { UnsavedChangesService } from '../../../core/services/unsaved-changes.service';
import {
  MAX_ITINERARY_LOCATION_LENGTH,
  MAX_ITINERARY_NOTES_LENGTH,
  MAX_ITINERARY_RESPONSIBLE_LENGTH,
  MAX_ITINERARY_TITLE_LENGTH,
} from '../../../core/validation-limits';
import {
  DialogRef,
  FormDialog,
  injectDialogData,
  injectDialogRef,
} from '../../../shared/dialog/dialog-ref';
import { Field } from '../../../shared/ui/field/field';
import { dateToHhmm, hhmmToDate, parseIsoDate, toIsoDate } from '../../../shared/util/date.util';
import { trimOrNull } from '../../../shared/util/text.util';

/** Datele foii: punctul editat sau `null` la creare. */
export interface ItineraryDialogData {
  /** Punctul din program editat; `null` la creare. */
  readonly item: ItineraryItem | null;
  /** Ziua preselectată la creare, din calendarul paginii. */
  readonly defaultDay?: string | null;
}

/** Valoarea salvată a formularului de punct. */
export interface ItineraryFormValue {
  /** Identificatorul punctului editat; `null` la creare. */
  readonly id: number | null;
  /** Titlul punctului. */
  readonly title: string;
  /** Ora „HH:mm” sau `null` când lipsește. */
  readonly startTime: string | null;
  /** Ziua ISO „AAAA-LL-ZZ” sau `null` când lipsește. */
  readonly dayDate: string | null;
  /** Locația. */
  readonly location: string;
  /** Persoana responsabilă. */
  readonly responsible: string;
  /** Notele. */
  readonly notes: string;
}

/** Valoarea implicită a formularului, folosită la creare. */
const EMPTY_FORM: ItineraryFormValue = {
  id: null,
  title: '',
  startTime: null,
  dayDate: null,
  location: '',
  responsible: '',
  notes: '',
};

/** Conținutul foii de creare/editare a unui punct din program; validarea și persistența stau aici. */
@Component({
  selector: 'app-itinerary-dialog',
  imports: [FormsModule, DatePicker, InputText, Field],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './itinerary-dialog.html',
  styleUrl: './itinerary-dialog.css',
})
export class ItineraryDialog implements FormDialog {
  private readonly i18n: I18nService = inject(I18nService);
  private readonly store: ItineraryStore = inject(ItineraryStore);
  private readonly toast: ToastService = inject(ToastService);
  private readonly unsaved: UnsavedChangesService = inject(UnsavedChangesService);
  private readonly ref: DialogRef<ItineraryFormValue> = injectDialogRef<ItineraryFormValue>();
  private readonly data: ItineraryDialogData | undefined = injectDialogData<ItineraryDialogData>();
  private readonly item: ItineraryItem | null = this.data?.item ?? null;

  protected get ro(): Dict {
    return this.i18n.dict();
  }

  /** Starea formularului foii. */
  protected readonly form = signal<ItineraryFormValue>(this.fromItem(this.item));
  /** Mesajul de eroare afișat deasupra câmpurilor. */
  protected readonly error = signal<string>('');
  /** Limitele de lungime, sincronă cu backend-ul. */
  protected readonly maxTitle: number = MAX_ITINERARY_TITLE_LENGTH;
  protected readonly maxLocation: number = MAX_ITINERARY_LOCATION_LENGTH;
  protected readonly maxResponsible: number = MAX_ITINERARY_RESPONSIBLE_LENGTH;
  protected readonly maxNotes: number = MAX_ITINERARY_NOTES_LENGTH;

  /** `true` cât timp formularul are titlu. */
  readonly valid = computed<boolean>(() => this.form().title.trim().length > 0);

  /** Ora formularului ca `Date`, pentru selectorul de oră. */
  protected readonly timeDate = computed<Date | null>(() => {
    const value: string | null = this.form().startTime;
    if (value === null) {
      return null;
    }
    const date: Date = hhmmToDate(value);
    return Number.isNaN(date.getTime()) ? null : date;
  });

  /** Ziua formularului ca `Date`, pentru selectorul de dată. */
  protected readonly dayDateDate = computed<Date | null>(() => parseIsoDate(this.form().dayDate));

  private saving = false;

  constructor() {
    this.unsaved.markClean();
  }

  /** Actualizează un câmp al formularului și marchează starea „modificat”. */
  protected patchForm(patch: Partial<ItineraryFormValue>): void {
    this.form.update((current: ItineraryFormValue) => ({ ...current, ...patch }));
    this.unsaved.markDirty();
  }

  /** Convertește data aleasă în selector în „HH:mm”; golul devine `null`. */
  protected onTimeChange(value: Date | null): void {
    this.patchForm({ startTime: dateToHhmm(value) || null });
  }

  /** Convertește ziua aleasă în ISO; golirea devine `null`. */
  protected onDayChange(value: Date | null): void {
    this.patchForm({ dayDate: toIsoDate(value) || null });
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
    const current: ItineraryFormValue = this.form();
    const title: string = current.title.trim();
    if (title.length === 0) {
      this.error.set(this.ro.itinerary.titleRequired);
      return;
    }
    this.error.set('');
    this.saving = true;
    const location: string | null = trimOrNull(current.location);
    const responsible: string | null = trimOrNull(current.responsible);
    const notes: string | null = trimOrNull(current.notes);
    try {
      if (current.id === null) {
        await this.store.createItem({
          title,
          startTime: current.startTime,
          dayDate: current.dayDate,
          location,
          responsible,
          notes,
        });
        this.toast.success(this.ro.itinerary.createdToast);
      } else {
        await this.store.updateItem(current.id, {
          title,
          startTime: current.startTime,
          dayDate: current.dayDate,
          location,
          responsible,
          notes,
        });
        this.toast.success(this.ro.itinerary.updatedToast);
      }
    } catch (cause) {
      // O singură notificare; foaia rămâne deschisă cu datele intacte.
      this.saving = false;
      this.error.set(appErrorMessage(cause, this.ro));
      return;
    }
    this.unsaved.markClean();
    void this.ref.close({ ...current, title });
  }

  /** Construiește starea formularului pornind de la un punct. */
  private fromItem(item: ItineraryItem | null): ItineraryFormValue {
    if (item === null) {
      return { ...EMPTY_FORM, dayDate: this.data?.defaultDay ?? null };
    }
    return {
      id: item.id,
      title: item.title,
      startTime: item.startTime,
      dayDate: item.dayDate,
      location: item.location ?? '',
      responsible: item.responsible ?? '',
      notes: item.notes ?? '',
    };
  }
}
