import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { InputText } from 'primeng/inputtext';
import { MultiSelect } from 'primeng/multiselect';
import { Select } from 'primeng/select';

import { appErrorMessage } from '../../../core/app-error';
import { Dict } from '../../../core/i18n/dict';
import { I18nService } from '../../../core/i18n/i18n.service';
import { MenuSection, MenuStore } from '../../../core/menu.store';
import { MenuItem, Nomenclature } from '../../../core/models';
import { ToastService } from '../../../core/services/toast.service';
import { UnsavedChangesService } from '../../../core/services/unsaved-changes.service';
import {
  MAX_MENU_DESCRIPTION_LENGTH,
  MAX_MENU_ITEM_NAME_LENGTH,
  MAX_MENU_UNIT_LENGTH,
} from '../../../core/validation-limits';
import {
  DialogRef,
  FormDialog,
  injectDialogData,
  injectDialogRef,
} from '../../../shared/dialog/dialog-ref';
import { Field } from '../../../shared/ui/field/field';
import { MoneyInput } from '../../../shared/ui/money-input/money-input';
import { parseQuantity } from '../../../shared/util/quantity.util';
import { trimOrNull } from '../../../shared/util/text.util';

/** Datele foii: elementul editat sau `null` la creare. */
export interface MenuDialogData {
  /** Elementul din meniu editat; `null` la creare. */
  readonly item: MenuItem | null;
  /** Secțiunea implicită la creare. */
  readonly defaultSection?: MenuSection;
}

/** Valoarea salvată a formularului de element. */
export interface MenuFormValue {
  /** Identificatorul elementului editat; `null` la creare. */
  readonly id: number | null;
  /** Secțiunea. */
  readonly section: MenuSection;
  /** Tipul elementului. */
  readonly typeId: number | null;
  /** Numele. */
  readonly name: string;
  /** Descrierea. */
  readonly description: string;
  /** Cui se aplică. */
  readonly appliesTo: string;
  /** Cantitatea pe persoană, în sutimi; `null` când lipsește. */
  readonly qtyPerPersonX100: number | null;
  /** Unitatea de măsură. */
  readonly unit: string;
  /** Prețul pe persoană, în subunități; `null` când lipsește. */
  readonly pricePerPerson: number | null;
  /** Restricțiile alimentare acoperite. */
  readonly tagIds: readonly number[];
}

/** Valoarea implicită a formularului, folosită la creare. */
const EMPTY_FORM: MenuFormValue = {
  id: null,
  section: 'food',
  typeId: null,
  name: '',
  description: '',
  appliesTo: 'all',
  qtyPerPersonX100: null,
  unit: '',
  pricePerPerson: null,
  tagIds: [],
};

/** Conținutul foii de creare/editare a unui element din meniu. */
@Component({
  selector: 'app-menu-dialog',
  imports: [FormsModule, Field, InputText, MoneyInput, MultiSelect, Select],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './menu-dialog.html',
  styleUrl: './menu-dialog.css',
})
export class MenuDialog implements FormDialog {
  private readonly i18n: I18nService = inject(I18nService);
  private readonly store: MenuStore = inject(MenuStore);
  private readonly toast: ToastService = inject(ToastService);
  private readonly unsaved: UnsavedChangesService = inject(UnsavedChangesService);
  private readonly ref: DialogRef<MenuFormValue> = injectDialogRef<MenuFormValue>();
  private readonly data: MenuDialogData | undefined = injectDialogData<MenuDialogData>();

  protected get ro(): Dict {
    return this.i18n.dict();
  }

  /** Starea formularului foii. */
  protected readonly form = signal<MenuFormValue>(this.fromItem(this.data?.item ?? null));
  /** Mesajul de eroare afișat deasupra câmpurilor. */
  protected readonly error = signal<string>('');
  /** Textul tastat în câmpul de cantitate. */
  protected readonly qtyDraft = signal<string>('');
  /** Limitele de lungime, sincronă cu backend-ul. */
  protected readonly maxName: number = MAX_MENU_ITEM_NAME_LENGTH;
  protected readonly maxDescription: number = MAX_MENU_DESCRIPTION_LENGTH;
  protected readonly maxUnit: number = MAX_MENU_UNIT_LENGTH;

  /** `true` cât timp formularul are nume și tip. */
  readonly valid = computed<boolean>(
    () => this.form().name.trim().length > 0 && this.form().typeId !== null,
  );

  /** Opțiunile secțiunii. */
  protected readonly sectionOptions = computed<readonly { value: MenuSection; label: string }[]>(
    () => [
      { value: 'food', label: this.ro.menu.sectionFood },
      { value: 'drink', label: this.ro.menu.sectionDrink },
    ],
  );

  /** Opțiunile tipului, filtrate după secțiunea aleasă. */
  protected readonly typeOptions = computed<readonly SelectOption[]>(() => {
    const types: readonly Nomenclature[] =
      this.form().section === 'food'
        ? this.store.nomenclatures().foodTypes
        : this.store.nomenclatures().drinkTypes;
    return types.map((type: Nomenclature) => ({ value: type.id, label: type.label }));
  });

  /** Opțiunile restricțiilor alimentare. */
  protected readonly tagOptions = computed<readonly SelectOption[]>(() =>
    this.store.nomenclatures().tags.map((tag: Nomenclature) => ({
      value: tag.id,
      label: tag.label,
    })),
  );

  /** Opțiunile destinației, în limba activă. */
  protected readonly appliesOptions = computed<readonly { value: string; label: string }[]>(() => [
    { value: 'all', label: this.ro.menu.appliesAll },
    { value: 'adults', label: this.ro.menu.appliesAdults },
    { value: 'children', label: this.ro.menu.appliesChildren },
  ]);

  private saving = false;

  constructor() {
    this.unsaved.markClean();
  }

  /** Actualizează un câmp al formularului și marchează starea „modificat”. */
  protected patchForm(patch: Partial<MenuFormValue>): void {
    this.form.update((current: MenuFormValue) => ({ ...current, ...patch }));
    this.unsaved.markDirty();
  }

  /** Schimbă secțiunea și golește tipul, ca să nu rămână invalid. */
  protected onSectionChange(value: MenuSection): void {
    this.patchForm({ section: value, typeId: null });
  }

  /** Primește textul tastat în câmpul de cantitate. */
  protected onQtyInput(text: string): void {
    this.qtyDraft.set(text);
  }

  /** Publică cantitatea la blur sau Enter; textul invalid revine la ultima valoare. */
  protected commitQty(event?: globalThis.Event): void {
    event?.preventDefault();
    const parsed = parseQuantity(this.qtyDraft());
    if (!parsed.ok) {
      this.qtyDraft.set(this.qtyDraftFrom(this.form().qtyPerPersonX100));
      return;
    }
    this.patchForm({ qtyPerPersonX100: parsed.x100 });
    this.qtyDraft.set(this.qtyDraftFrom(parsed.x100));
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
    const current: MenuFormValue = this.form();
    const name: string = current.name.trim();
    if (name.length === 0 || current.typeId === null) {
      this.error.set(this.ro.menu.nameRequired);
      return;
    }
    this.error.set('');
    this.saving = true;
    // Publicăm ultima schiță de cantitate, ca Enter fără blur să nu o piardă.
    this.commitQty();
    const value: MenuFormValue = this.form();
    const description: string | null = trimOrNull(value.description);
    const unit: string | null = trimOrNull(value.unit);
    try {
      if (value.id === null) {
        await this.store.createItem({
          section: value.section,
          typeId: value.typeId as number,
          name,
          description,
          appliesTo: value.appliesTo,
          qtyPerPersonX100: value.qtyPerPersonX100,
          unit,
          pricePerPerson: value.pricePerPerson,
        });
        this.toast.success(this.ro.menu.createdToast);
      } else {
        await this.store.updateItem(value.id, {
          section: value.section,
          typeId: value.typeId,
          name,
          description,
          appliesTo: value.appliesTo,
          qtyPerPersonX100: value.qtyPerPersonX100,
          unit,
          pricePerPerson: value.pricePerPerson,
        });
        await this.store.setItemTags(value.id, value.tagIds);
        this.toast.success(this.ro.menu.updatedToast);
      }
    } catch (cause) {
      // O singură notificare; foaia rămâne deschisă cu datele intacte.
      this.saving = false;
      this.error.set(appErrorMessage(cause, this.ro));
      return;
    }
    this.unsaved.markClean();
    void this.ref.close({ ...value, name });
  }

  /** Construiește starea formularului pornind de la un element. */
  private fromItem(item: MenuItem | null): MenuFormValue {
    if (item === null) {
      return { ...EMPTY_FORM, section: this.data?.defaultSection ?? 'food' };
    }
    return {
      id: item.id,
      section: item.section === 'drink' ? 'drink' : 'food',
      typeId: item.typeId,
      name: item.name,
      description: item.description ?? '',
      appliesTo: item.appliesTo,
      qtyPerPersonX100: item.qtyPerPersonX100,
      unit: item.unit ?? '',
      pricePerPerson: item.pricePerPerson,
      tagIds: [...item.tagIds],
    };
  }

  /** Textul câmpului de cantitate pentru o valoare în sutimi. */
  private qtyDraftFrom(x100: number | null): string {
    if (x100 === null) {
      return '';
    }
    const whole: string = String(Math.trunc(x100 / 100));
    const fraction: number = Math.abs(x100 % 100);
    return fraction === 0 ? whole : `${whole},${String(fraction).padStart(2, '0').replace(/0$/, '')}`;
  }
}

/** O opțiune pentru selectoarele PrimeNG (valoare + etichetă). */
interface SelectOption {
  readonly value: number;
  readonly label: string;
}