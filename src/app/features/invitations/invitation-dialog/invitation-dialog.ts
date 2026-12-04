import { ChangeDetectionStrategy, Component, computed, inject, signal, Signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DatePicker } from 'primeng/datepicker';
import { Select } from 'primeng/select';

import { appErrorMessage } from '../../../core/app-error';
import { Dict } from '../../../core/i18n/dict';
import { I18nService } from '../../../core/i18n/i18n.service';
import { InvitationRow, InvitationsStore } from '../../../core/invitations.store';
import { InvitationPatch, Nomenclature } from '../../../core/models';
import { ToastService } from '../../../core/services/toast.service';
import { UnsavedChangesService } from '../../../core/services/unsaved-changes.service';
import { parseIsoDate, toIsoDate } from '../../../shared/util/date.util';
import { trimOrNull } from '../../../shared/util/text.util';
import { DialogRef, FormDialog, injectDialogData, injectDialogRef } from '../../../shared/dialog/dialog-ref';
import { Field } from '../../../shared/ui/field/field';

/** Datele foii de invitație: rândul invitat × eveniment editat. */
export interface InvitationDialogData {
  /** Rândul editat. */
  readonly row: InvitationRow;
}

/** Valoarea salvată a formularului de invitație (payload-ul promisiunii). */
export interface InvitationFormValue {
  /** Statusul invitației. */
  readonly statusId: number;
  /** Canalul de trimitere; `null` dacă nu e setat. */
  readonly channelId: number | null;
  /** Data trimiterii. */
  readonly sentOn: string;
  /** Data răspunsului. */
  readonly respondedOn: string;
  /** Data mementoului. */
  readonly remindOn: string;
  /** Notele invitației. */
  readonly notes: string;
}

/** Starea internă a formularului foii de invitație. */
interface InvitationFormState {
  /** Statusul ales (poate fi golit de select). */
  readonly statusId: number | null;
  /** Canalul ales. */
  readonly channelId: number | null;
  /** Data trimiterii. */
  readonly sentOn: string;
  /** Data răspunsului. */
  readonly respondedOn: string;
  /** Data mementoului. */
  readonly remindOn: string;
  /** Notele invitației. */
  readonly notes: string;
}

/** Valoarea implicită a formularului. */
const EMPTY_FORM: InvitationFormState = {
  statusId: null,
  channelId: null,
  sentOn: '',
  respondedOn: '',
  remindOn: '',
  notes: '',
};

/** Conținutul foii de editare a invitației; validarea, persistența și închiderea stau aici. */
@Component({
  selector: 'app-invitation-dialog',
  imports: [FormsModule, DatePicker, Field, Select],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './invitation-dialog.html',
  styleUrl: './invitation-dialog.css',
})
export class InvitationDialog implements FormDialog {
  private readonly i18n: I18nService = inject(I18nService);
  private readonly store: InvitationsStore = inject(InvitationsStore);
  private readonly toast: ToastService = inject(ToastService);
  private readonly unsaved: UnsavedChangesService = inject(UnsavedChangesService);
  private readonly ref: DialogRef<InvitationFormValue> = injectDialogRef<InvitationFormValue>();
  private readonly target: InvitationRow | null =
    injectDialogData<InvitationDialogData>()?.row ?? null;

  protected get ro(): Dict {
    return this.i18n.dict();
  }

  /** Starea formularului foii. */
  protected readonly form = signal<InvitationFormState>({ ...EMPTY_FORM });
  /** Datele formularului ca `Date` (memorate), pentru selectoarele de dată. */
  protected readonly sentDate = computed<Date | null>(() => parseIsoDate(this.form().sentOn));
  protected readonly respondedDate = computed<Date | null>(() => parseIsoDate(this.form().respondedOn));
  protected readonly remindDate = computed<Date | null>(() => parseIsoDate(this.form().remindOn));
  /** Mesajul de eroare afișat inline în foaie, sau `null`. */
  protected readonly formError = signal<string | null>(null);

  /** `true` cât timp notele încărcate nu depășesc limita backend-ului. */
  readonly valid = computed<boolean>(() => (this.form().notes ?? '').length <= 2000);

  /** Opțiunile pentru selectoarele de status și canal. */
  protected readonly statusOptions: Signal<readonly SelectOption[]> = computed(() =>
    this.toOptions(this.store.nomenclatures().statuses),
  );
  protected readonly channelOptions: Signal<readonly SelectOption[]> = computed(() =>
    this.toOptions(this.store.nomenclatures().channels),
  );

  private saving = false;

  constructor() {
    const row: InvitationRow | null = this.target;
    if (row !== null) {
      this.form.set({
        statusId: row.invitation.statusId,
        channelId: row.invitation.channelId,
        sentOn: row.invitation.sentOn ?? '',
        respondedOn: row.invitation.respondedOn ?? '',
        remindOn: row.invitation.remindOn ?? '',
        notes: row.invitation.notes ?? '',
      });
    }
    this.unsaved.markClean();
  }

  /** Utilitar pentru date, accesibil șablonului. */
  protected readonly toIsoDate = toIsoDate;

  /** Actualizează un câmp al formularului și marchează starea „modificat”. */
  protected patchForm(patch: Partial<InvitationFormState>): void {
    this.form.update((current: InvitationFormState) => ({ ...current, ...patch }));
    this.unsaved.markDirty();
  }

  /** Extrage valoarea dintr-un eveniment de input. */
  protected asInput(event: globalThis.Event): string {
    return (event.target as HTMLInputElement).value;
  }

  /** Salvează formularul; erorile de backend apar inline și țin foaia deschisă. */
  async submit(): Promise<void> {
    if (this.saving) {
      return;
    }
    const row: InvitationRow | null = this.target;
    if (row === null) {
      return;
    }
    this.saving = true;
    const current: InvitationFormState = this.form();
    const statusId: number = current.statusId ?? row.invitation.statusId;
    const patch: InvitationPatch = {
      statusId,
      channelId: current.channelId,
      sentOn: trimOrNull(current.sentOn),
      respondedOn: trimOrNull(current.respondedOn),
      remindOn: trimOrNull(current.remindOn),
      notes: trimOrNull(current.notes),
    };
    try {
      await this.store.updateInvitation(row.invitation.id, patch);
    } catch (cause) {
      // Eroarea de backend (ex. răspuns înainte de trimitere) se afișează inline.
      this.saving = false;
      this.formError.set(appErrorMessage(cause, this.ro));
      return;
    }
    this.formError.set(null);
    this.toast.success(this.ro.invitations.updatedToast);
    this.unsaved.markClean();
    void this.ref.close({
      statusId,
      channelId: current.channelId,
      sentOn: current.sentOn,
      respondedOn: current.respondedOn,
      remindOn: current.remindOn,
      notes: current.notes,
    });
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
