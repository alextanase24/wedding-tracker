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
import { InputText } from 'primeng/inputtext';
import { Select } from 'primeng/select';

import { appErrorMessage } from '../../../core/app-error';
import { GiftsStore, MONETARY_GIFT_TYPE_CODE } from '../../../core/gifts.store';
import { Dict } from '../../../core/i18n/dict';
import { I18nService } from '../../../core/i18n/i18n.service';
import { Event, Gift, GiftPatch, NewGift, Nomenclature } from '../../../core/models';
import { EventContextService } from '../../../core/services/event-context.service';
import { ToastService } from '../../../core/services/toast.service';
import { UnsavedChangesService } from '../../../core/services/unsaved-changes.service';
import { GuestsStore } from '../../../core/guests.store';
import {
  MAX_GIFT_DESCRIPTION_LENGTH,
  MAX_GIFT_GIVER_NAME_LENGTH,
  MAX_GIFT_NOTES_LENGTH,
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
import { MoneyInput } from '../../../shared/ui/money-input/money-input';

/** Datele foii de cadou: cadoul editat (sau `null` la creare) și evenimentul implicit. */
export interface GiftDialogData {
  /** Cadoul editat; `null` la creare. */
  readonly gift: Gift | null;
  /** Evenimentul implicit la creare; `null` înseamnă General. */
  readonly defaultEventId: number | null;
}

/** Valoarea salvată a formularului de cadou (payload-ul promisiunii). */
export interface GiftFormValue {
  /** Identificatorul cadoului editat; `null` la creare. */
  readonly id: number | null;
  /** Invitatul care oferă; `null` pentru donator liber. */
  readonly guestId: number | null;
  /** Numele donatorului liber; `null` când există invitat. */
  readonly giverName: string | null;
  /** Tipul cadoului. */
  readonly giftTypeId: number | null;
  /** Suma, în subunități; `null` când lipsește. */
  readonly amount: number | null;
  /** Descrierea. */
  readonly description: string;
  /** Evenimentul; `null` pentru General. */
  readonly eventId: number | null;
  /** Data primirii, ISO; șir gol când lipsește. */
  readonly receivedOn: string;
  /** Notele. */
  readonly notes: string;
}

/** Valoarea implicită a formularului, folosită la creare. */
const EMPTY_FORM: GiftFormValue = {
  id: null,
  guestId: null,
  giverName: null,
  giftTypeId: null,
  amount: null,
  description: '',
  eventId: null,
  receivedOn: '',
  notes: '',
};

/** Conținutul foii de creare/editare cadou; validarea, persistența și închiderea stau aici. */
@Component({
  selector: 'app-gift-dialog',
  imports: [FormsModule, DatePicker, Field, InputText, MoneyInput, Select],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './gift-dialog.html',
  styleUrl: './gift-dialog.css',
})
export class GiftDialog implements FormDialog {
  private readonly i18n: I18nService = inject(I18nService);
  private readonly store: GiftsStore = inject(GiftsStore);
  private readonly guests: GuestsStore = inject(GuestsStore);
  private readonly eventContext: EventContextService = inject(EventContextService);
  private readonly toast: ToastService = inject(ToastService);
  private readonly unsaved: UnsavedChangesService = inject(UnsavedChangesService);
  private readonly ref: DialogRef<GiftFormValue> = injectDialogRef<GiftFormValue>();
  private readonly data: GiftDialogData = injectDialogData<GiftDialogData>() ?? {
    gift: null,
    defaultEventId: null,
  };

  protected get ro(): Dict {
    return this.i18n.dict();
  }

  /** Starea formularului foii. */
  protected readonly form = signal<GiftFormValue>({ ...EMPTY_FORM });
  /** Modul donatorului: invitat existent sau donator liber. */
  protected readonly giverMode = signal<'guest' | 'alt'>('guest');
  /** Mesajul de validare afișat sub formular. */
  protected readonly error = signal<string>('');
  /** `true` după ce un câmp obligatoriu a fost părăsit. */
  protected readonly touched = signal<boolean>(false);
  /** Limitele de lungime, sincronă cu backend-ul. */
  protected readonly maxGiverName: number = MAX_GIFT_GIVER_NAME_LENGTH;
  protected readonly maxDescription: number = MAX_GIFT_DESCRIPTION_LENGTH;
  protected readonly maxNotes: number = MAX_GIFT_NOTES_LENGTH;

  /** `true` când tipul ales este monetar, caz în care suma devine obligatorie. */
  protected readonly monetary: Signal<boolean> = computed(() => {
    const type: Nomenclature | undefined = this.store.types().find(
      (item: Nomenclature) => item.id === this.form().giftTypeId,
    );
    return type?.code === MONETARY_GIFT_TYPE_CODE;
  });

  /** `true` cât timp formularul are donator, tip și sumă (unde tipul o cere). */
  readonly valid = computed<boolean>(() => {
    const current: GiftFormValue = this.form();
    const giverOk: boolean =
      this.giverMode() === 'guest'
        ? current.guestId !== null
        : (current.giverName ?? '').trim().length > 0;
    const amountOk: boolean = !this.monetary() || current.amount !== null;
    return giverOk && current.giftTypeId !== null && amountOk;
  });

  /** Opțiunile de invitat pentru selectarea căutabilă. */
  protected readonly guestOptions: Signal<readonly SelectOption[]> = computed(() =>
    this.guests.guests().map((guest) => ({ value: guest.id, label: guest.displayName })),
  );

  /** Opțiunile de tip pentru selectoare. */
  protected readonly typeOptions: Signal<readonly SelectOption[]> = computed(() =>
    this.store.types().map((item: Nomenclature) => ({ value: item.id, label: item.label })),
  );

  /** Opțiunile de eveniment, cu intrarea General (valoare `null`) la final. */
  protected readonly eventOptions: Signal<readonly SelectOption[]> = computed(() => {
    const options: SelectOption[] = this.eventContext.events().map((event: Event) => ({
      value: event.id,
      label: event.name,
    }));
    options.push({ value: null, label: this.ro.gifts.generalGroup });
    return options;
  });

  /** Data primirii ca `Date`, pentru calendar. */
  protected readonly receivedDate = computed<Date | null>(() => parseIsoDate(this.form().receivedOn));

  /** Serializează data aleasă în calendar ca ISO. */
  protected readonly toIsoDate = toIsoDate;

  private saving = false;

  constructor() {
    void this.guests.load();
    const gift: Gift | null = this.data.gift;
    if (gift === null) {
      this.form.set({
        ...EMPTY_FORM,
        eventId: this.data.defaultEventId,
        receivedOn: todayIso(),
      });
    } else {
      this.form.set({
        id: gift.id,
        guestId: gift.guestId,
        giverName: gift.giverName,
        giftTypeId: gift.giftTypeId,
        amount: gift.amount,
        description: gift.description ?? '',
        eventId: gift.eventId,
        receivedOn: gift.receivedOn ?? '',
        notes: gift.notes ?? '',
      });
      this.giverMode.set(gift.guestId === null ? 'alt' : 'guest');
    }
    this.unsaved.markClean();
  }

  /** Actualizează un câmp al formularului și marchează starea „modificat”. */
  protected patchForm(patch: Partial<GiftFormValue>): void {
    this.form.update((current: GiftFormValue) => ({ ...current, ...patch }));
    this.unsaved.markDirty();
  }

  /** Comută modul donatorului și golește câmpul celălt. */
  protected setGiverMode(mode: 'guest' | 'alt'): void {
    if (mode === this.giverMode()) {
      return;
    }
    this.giverMode.set(mode);
    this.patchForm(mode === 'guest' ? { giverName: null } : { guestId: null });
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
    const current: GiftFormValue = this.form();
    const guestId: number | null = this.giverMode() === 'guest' ? current.guestId : null;
    const giverName: string | null =
      this.giverMode() === 'alt' ? trimOrNull(current.giverName ?? '') : null;
    if (guestId === null && giverName === null) {
      this.error.set(this.ro.gifts.giverRequired);
      this.saving = false;
      return;
    }
    if (current.giftTypeId === null) {
      this.error.set(this.ro.gifts.typePlaceholder);
      this.saving = false;
      return;
    }
    if (this.monetary() && current.amount === null) {
      this.error.set(this.ro.gifts.amountRequired);
      this.saving = false;
      return;
    }
    this.error.set('');
    const receivedOn: string | null = trimOrNull(current.receivedOn);
    try {
      if (current.id === null) {
        const input: NewGift = {
          guestId,
          giverName,
          eventId: current.eventId,
          giftTypeId: current.giftTypeId,
          amount: current.amount,
          description: trimOrNull(current.description),
          receivedOn,
          notes: trimOrNull(current.notes),
        };
        await this.store.createGift(input);
        this.toast.success(this.ro.gifts.createdToast);
      } else {
        const patch: GiftPatch = {
          guestId,
          giverName,
          eventId: current.eventId,
          giftTypeId: current.giftTypeId,
          amount: current.amount,
          description: trimOrNull(current.description),
          receivedOn,
          notes: trimOrNull(current.notes),
        };
        await this.store.updateGift(current.id, patch);
        this.toast.success(this.ro.gifts.updatedToast);
      }
    } catch (cause) {
      // O singură notificare; foaia rămâne deschisă cu datele intacte.
      this.saving = false;
      this.error.set(appErrorMessage(cause, this.ro));
      return;
    }

    this.unsaved.markClean();
    void this.ref.close({ ...this.form(), guestId, giverName, receivedOn: receivedOn ?? '' });
  }
}

/** O opțiune pentru selectoarele PrimeNG (valoare + etichetă). */
interface SelectOption {
  readonly value: number | null;
  readonly label: string;
}

/** Data de azi în format ISO. */
function todayIso(): string {
  const now: Date = new Date();
  const pad = (value: number): string => String(value).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}