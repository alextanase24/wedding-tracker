import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
  Signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Checkbox } from 'primeng/checkbox';
import { InputText } from 'primeng/inputtext';
import { MultiSelect } from 'primeng/multiselect';
import { Select } from 'primeng/select';
import { ToggleSwitch } from 'primeng/toggleswitch';

import { ApiService } from '../../../core/api.service';
import { appErrorMessage, isAppError } from '../../../core/app-error';
import { Dict } from '../../../core/i18n/dict';
import { I18nService } from '../../../core/i18n/i18n.service';
import {
  Event,
  Guest,
  GuestPatch,
  Invitation,
  NewGuest,
  Nomenclature,
} from '../../../core/models';
import { GuestsStore } from '../../../core/guests.store';
import { EventContextService } from '../../../core/services/event-context.service';
import { ToastService } from '../../../core/services/toast.service';
import { UnsavedChangesService } from '../../../core/services/unsaved-changes.service';
import { trimOrNull } from '../../../shared/util/text.util';
import { DialogRef, FormDialog, injectDialogData, injectDialogRef } from '../../../shared/dialog/dialog-ref';
import { Field } from '../../../shared/ui/field/field';

/** Datele foii de invitat: invitatul editat (sau `null` la creare) și evenimentele implicite. */
export interface GuestDialogData {
  /** Invitatul editat; `null` la creare. */
  readonly guest: Guest | null;
  /** Evenimentele bifate implicit la creare. */
  readonly defaultEventIds: readonly number[];
}

/** Valoarea salvată a formularului de invitat (payload-ul promisiunii). */
export interface GuestFormValue {
  /** Identificatorul invitatului editat; `null` la creare. */
  readonly id: number | null;
  /** Numele invitatului. */
  readonly name: string;
  /** Telefonul. */
  readonly phone: string;
  /** E-mailul. */
  readonly email: string;
  /** Tipul invitatului. */
  readonly guestTypeId: number | null;
  /** Partea invitatului. */
  readonly sideId: number | null;
  /** Grupul invitatului. */
  readonly groupId: number | null;
  /** Categoria de vârstă. */
  readonly ageCategory: string;
  /** Evenimentele la care este invitat. */
  readonly eventIds: readonly number[];
  /** Notele alimentare. */
  readonly dietaryNotes: string;
  /** Notele generale. */
  readonly notes: string;
  /** Numele însoțitorului de creat. */
  readonly plusOneName: string;
  /** Restricțiile alimentare alese. */
  readonly dietaryTagIds: readonly number[];
}

/** Valoarea implicită a formularului, folosită la creare. */
const EMPTY_FORM: GuestFormValue = {
  id: null,
  name: '',
  phone: '',
  email: '',
  guestTypeId: null,
  sideId: null,
  groupId: null,
  ageCategory: 'adult',
  eventIds: [],
  dietaryNotes: '',
  notes: '',
  plusOneName: '',
  dietaryTagIds: [],
};

/** Conținutul foii de creare/editare invitat; validarea, persistența și închiderea stau aici. */
@Component({
  selector: 'app-guest-dialog',
  imports: [FormsModule, Checkbox, Field, InputText, MultiSelect, Select, ToggleSwitch],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './guest-dialog.html',
  styleUrl: './guest-dialog.css',
})
export class GuestDialog implements FormDialog {
  private readonly i18n: I18nService = inject(I18nService);
  private readonly store: GuestsStore = inject(GuestsStore);
  private readonly eventContext: EventContextService = inject(EventContextService);
  private readonly api: ApiService = inject(ApiService);
  private readonly toast: ToastService = inject(ToastService);
  private readonly unsaved: UnsavedChangesService = inject(UnsavedChangesService);
  private readonly ref: DialogRef<GuestFormValue> = injectDialogRef<GuestFormValue>();
  private readonly data: GuestDialogData = injectDialogData<GuestDialogData>() ?? {
    guest: null,
    defaultEventIds: [],
  };

  protected get ro(): Dict {
    return this.i18n.dict();
  }

  /** Starea formularului foii. */
  protected readonly form = signal<GuestFormValue>({ ...EMPTY_FORM });
  /** Comutatorul notelor alimentare: textarea se afișează doar când e activ. */
  protected readonly dietaryOn = signal<boolean>(false);
  /** Mesajul de validare afișat sub titlu. */
  protected readonly error = signal<string>('');
  /** `true` după ce câmpul obligatoriu a fost părăsit, ca eroarea să apară la invalid+atingere. */
  protected readonly touched = signal<boolean>(false);
  /** Eroarea de backend a telefonului, afișată inline sub câmp. */
  protected readonly phoneError = signal<string>('');
  /** Eroarea de backend a e-mailului, afișată inline sub câmp. */
  protected readonly emailError = signal<string>('');

  /** `true` cât timp numele e completat. */
  readonly valid = computed<boolean>(() => this.form().name.trim().length > 0);

  /** Opțiunile de tip, parte și grup pentru selectoare. */
  protected readonly typeOptions: Signal<readonly SelectOption[]> = computed(() =>
    this.toOptions(this.store.nomenclatures().types),
  );
  protected readonly sideOptions: Signal<readonly SelectOption[]> = computed(() =>
    this.toOptions(this.store.nomenclatures().sides),
  );
  protected readonly groupOptions: Signal<readonly SelectOption[]> = computed(() =>
    this.toOptions(this.store.nomenclatures().groups),
  );
  /** Opțiunile restricțiilor alimentare pentru selecția multiplă. */
  protected readonly dietaryTagOptions: Signal<readonly SelectOption[]> = computed(() =>
    this.toOptions(this.store.nomenclatures().tags),
  );

  /** Evenimentele încărcate, folosite pentru bifele „Invitat la”. */
  protected readonly events: Signal<readonly Event[]> = this.eventContext.events;

  /** Opțiunile de vârstă pentru segmentul din formular, în limba activă. */
  protected readonly ageOptions = computed<readonly { value: string; label: string }[]>(() => [
    { value: 'adult', label: this.ro.guests.ageAdult },
    { value: 'child', label: this.ro.guests.ageChild },
  ]);

  private saving = false;
  private initialEventIds: readonly number[] = [];
  private invitationsLoaded: Promise<void> = Promise.resolve();

  constructor() {
    const guest: Guest | null = this.data.guest;
    if (guest === null) {
      this.form.set({ ...EMPTY_FORM, eventIds: [...this.data.defaultEventIds] });
    } else {
      this.form.set({
        id: guest.id,
        name: guest.name ?? '',
        phone: guest.phone ?? '',
        email: guest.email ?? '',
        guestTypeId: guest.guestTypeId,
        sideId: guest.sideId,
        groupId: guest.groupId,
        ageCategory: guest.ageCategory,
        eventIds: [],
        dietaryNotes: guest.dietaryNotes ?? '',
        notes: guest.notes ?? '',
        plusOneName: '',
        dietaryTagIds: [...guest.dietaryTagIds],
      });
      // Notele alimentare existente pornesc cu comutatorul activ și textul precompletat.
      this.dietaryOn.set((guest.dietaryNotes ?? '').trim().length > 0);
      this.invitationsLoaded = this.loadInvitedEvents(guest.id);
    }
    this.unsaved.markClean();
    void this.store.ensureNomenclatures();
  }

  /** Actualizează un câmp al formularului și marchează starea „modificat”. */
  protected patchForm(patch: Partial<GuestFormValue>): void {
    this.form.update((current: GuestFormValue) => ({ ...current, ...patch }));
    if (patch.phone !== undefined) {
      this.phoneError.set('');
    }
    if (patch.email !== undefined) {
      this.emailError.set('');
    }
    this.unsaved.markDirty();
  }

  /** Comută notele alimentare; la dezactivare golește textul, ca un câmp ascuns să nu fie trimis. */
  protected setDietaryOn(on: boolean): void {
    this.dietaryOn.set(on);
    if (!on) {
      this.patchForm({ dietaryNotes: '' });
    }
  }

  /** Comută includerea unui eveniment în formular. */
  protected toggleEvent(eventId: number, checked: boolean): void {
    const set = new Set<number>(this.form().eventIds);
    if (checked) {
      set.add(eventId);
    } else {
      set.delete(eventId);
    }
    this.patchForm({ eventIds: [...set] });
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
    await this.invitationsLoaded;
    const current: GuestFormValue = this.form();
    const name: string = current.name.trim();
    if (name.length === 0) {
      this.error.set(this.ro.guests.nameRequired);
      this.saving = false;
      return;
    }
    this.error.set('');
    this.phoneError.set('');
    this.emailError.set('');

    const eventIds: readonly number[] = current.eventIds;
    const tagIds: readonly number[] = [...current.dietaryTagIds];
    let savedGuestId: number | null = null;
    try {
      if (current.id === null) {
        const input: NewGuest = {
          name,
          phone: trimOrNull(current.phone),
          email: trimOrNull(current.email),
          guestTypeId: current.guestTypeId,
          sideId: current.sideId,
          groupId: current.groupId,
          ageCategory: current.ageCategory,
          // Comutatorul oprit anulează notele alimentare, chiar dacă textul a rămas în stoc.
          dietaryNotes: this.dietaryOn() ? trimOrNull(current.dietaryNotes) : null,
          notes: trimOrNull(current.notes),
          eventIds: [...eventIds],
        };
        await this.store.createGuest(input);
        savedGuestId = this.store
          .guests()
          .find(
            (guest: Guest) =>
              guest.name === name && guest.plusOneOf === null,
          )?.id ?? null;
        this.toast.success(this.ro.guests.createdToast.replace('{name}', name));
        await this.maybeCreatePlusOne(current.plusOneName, savedGuestId ?? undefined);
      } else {
        const patch: GuestPatch = {
          name,
          phone: trimOrNull(current.phone),
          email: trimOrNull(current.email),
          guestTypeId: current.guestTypeId,
          sideId: current.sideId,
          groupId: current.groupId,
          ageCategory: current.ageCategory,
          // Comutatorul oprit anulează notele alimentare, chiar dacă textul a rămas în stoc.
          dietaryNotes: this.dietaryOn() ? trimOrNull(current.dietaryNotes) : null,
          notes: trimOrNull(current.notes),
        };
        await this.store.updateGuest(current.id, patch);
        savedGuestId = current.id;
        this.toast.success(this.ro.guests.updatedToast.replace('{name}', name));
        await this.syncInvitedEvents(current.id, eventIds);
        await this.maybeCreatePlusOne(current.plusOneName, current.id);
      }
      if (savedGuestId !== null) {
        await this.store.setGuestDietaryTags(savedGuestId, tagIds);
      }
    } catch (cause) {
      // O singură notificare de eroare; foaia rămâne deschisă cu datele intacte.
      this.saving = false;
      if (!this.applyFieldError(cause)) {
        this.toast.error(appErrorMessage(cause, this.ro));
      }
      return;
    }

    this.unsaved.markClean();
    void this.ref.close({ ...this.form(), name });
  }

  /** Așază eroarea de validare a backend-ului pe câmpul vizat de mesaj; `false` dacă nu se poate mapa. */
  private applyFieldError(cause: unknown): boolean {
    if (!isAppError(cause) || cause.kind !== 'validation') {
      return false;
    }
    const message: string = cause.message.toLowerCase();
    const text: string = appErrorMessage(cause, this.ro);
    if (message.includes('e-mail')) {
      this.emailError.set(text);
      return true;
    }
    if (message.includes('telefon')) {
      this.phoneError.set(text);
      return true;
    }
    return false;
  }

  /** Încarcă evenimentele invitate ale invitatului editat și le bifează. */  private async loadInvitedEvents(guestId: number): Promise<void> {
    try {
      const invitations: readonly Invitation[] = await this.api.invitationsListForGuest(guestId);
      this.initialEventIds = invitations.map((invitation: Invitation) => invitation.eventId);
    } catch {
      this.initialEventIds = [];
    }
    if (this.form().eventIds.length === 0) {
      const ids: readonly number[] = this.initialEventIds;
      this.form.update((current: GuestFormValue) => ({ ...current, eventIds: ids }));
    }
  }

  /** Creează un însoțitor pentru invitatul principal, dacă s-a cerut. */
  private async maybeCreatePlusOne(name: string, mainId?: number): Promise<void> {
    const trimmed: string = name.trim();
    if (trimmed.length === 0) {
      return;
    }
    if (mainId === undefined) {
      // La creare, invitatul principal tocmai a fost creat; îl regăsim după nume.
      const created: Guest | undefined = this.store
        .guests()
        .find(
          (guest: Guest) =>
            guest.name === this.form().name.trim() && guest.plusOneOf === null,
        );
      if (created) {
        await this.api.guestsCreatePlusOne(created.id, trimmed);
        await this.store.load();
        this.toast.success(this.ro.guests.plusOneCreatedToast);
      }
      return;
    }
    await this.api.guestsCreatePlusOne(mainId, trimmed);
    await this.store.load();
    this.toast.success(this.ro.guests.plusOneCreatedToast);
  }

  /** Aliniază evenimentele invitate la cele bifate în formular. */
  private async syncInvitedEvents(guestId: number, eventIds: readonly number[]): Promise<void> {
    const current: readonly number[] = this.initialEventIds;
    const same =
      current.length === eventIds.length &&
      current.every((id: number) => eventIds.includes(id));
    if (!same) {
      await this.api.invitationsSetEvents(guestId, [...eventIds]);
      await this.store.load();
    }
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
