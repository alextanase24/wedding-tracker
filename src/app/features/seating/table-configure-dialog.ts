import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
  Signal,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { InputNumber } from 'primeng/inputnumber';
import { InputText } from 'primeng/inputtext';
import { Slider } from 'primeng/slider';

import { appErrorMessage, isAppError } from '../../core/app-error';
import { Dict } from '../../core/i18n/dict';
import { I18nService } from '../../core/i18n/i18n.service';
import { SeatingGuest, SeatingTable } from '../../core/models';
import { SeatingStore } from '../../core/seating.store';
import { ConfirmService } from '../../core/services/confirm.service';
import { EventContextService } from '../../core/services/event-context.service';
import { ToastService } from '../../core/services/toast.service';
import { DialogRef, FormDialog, injectDialogData, injectDialogRef } from '../../shared/dialog/dialog-ref';
import { Field } from '../../shared/ui/field/field';
import { DEFAULT_TABLE_SEAT_GAP, DEFAULT_TABLE_SEATS, DEFAULT_TABLE_SHAPE } from '../../shared/util/seating.util';

/** Valoarea salvată a foii de configurare a mesei. */
export interface TableConfigureValue {
  readonly name: string;
  readonly shape: string;
  readonly seats: number;
  readonly confirmRemoval: boolean;
}

/** Datele foii de configurare a mesei. */
export interface TableConfigureDialogData {
  readonly table: SeatingTable | null;
}

/** O variantă de formă pentru segmentul din foaie. */
interface ShapeOption {
  readonly value: string;
  readonly label: string;
  readonly icon: string;
}

/** Un stepper de locuri pe o parte a mesei. */
interface SideStepper {
  readonly key: 'top' | 'right' | 'bottom' | 'left';
  readonly label: string;
}

const MIN_SEATS = 2;
const MAX_SEATS = 20;
const MAX_SIDE_SEATS = 20;
const MIN_GAP = 0;
const MAX_GAP = 10;

/** Conținutul foii de creare/configurare a unei mese. */
@Component({
  selector: 'app-table-configure-dialog',
  imports: [FormsModule, Field, InputText, Slider, InputNumber],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './table-configure-dialog.html',
  styleUrl: './table-configure-dialog.css',
})
export class TableConfigureDialog implements FormDialog {
  private readonly i18n: I18nService = inject(I18nService);
  private readonly store: SeatingStore = inject(SeatingStore);
  private readonly confirm: ConfirmService = inject(ConfirmService);
  private readonly eventContext: EventContextService = inject(EventContextService);
  private readonly toast: ToastService = inject(ToastService);
  private readonly ref: DialogRef<TableConfigureValue> = injectDialogRef<TableConfigureValue>();
  private readonly data: TableConfigureDialogData = injectDialogData<TableConfigureDialogData>() ?? {
    table: null,
  };

  protected get ro(): Dict {
    return this.i18n.dict();
  }

  /** Referința câmpului numeric, pentru resincronizarea valorii interne. */
  private readonly numberRef = viewChild.required<InputNumber>('seatsNumber');

  /** Referința câmpului numeric al spațiului, pentru resincronizare. */
  private readonly gapRef = viewChild.required<InputNumber>('gapNumber');

  /** Starea formularului. */
  protected readonly name = signal<string>(this.data.table?.name ?? '');
  protected readonly shape = signal<string>(this.data.table?.shape ?? DEFAULT_TABLE_SHAPE);
  protected readonly seats = signal<number>(this.data.table?.seats ?? DEFAULT_TABLE_SEATS);
  /** Schița locurilor tastate; aplicată doar la blur sau Enter. */
  protected readonly seatsDraft = signal<number | null>(this.data.table?.seats ?? DEFAULT_TABLE_SEATS);
  /** Spațiul minim între locuri, în procente. */
  protected readonly seatGap = signal<number>(this.data.table?.seatGap ?? DEFAULT_TABLE_SEAT_GAP);
  /** Schița spațiului tastat; aplicată doar la blur sau Enter. */
  protected readonly seatGapDraft = signal<number | null>(
    this.data.table?.seatGap ?? DEFAULT_TABLE_SEAT_GAP,
  );
  /** Contorii de locuri pe părți, pentru formele cu părți. */
  protected readonly sideCounts = signal<readonly number[]>(this.initialSides());
  /** `true` după ce utilizatorul a modificat manual contorii. */
  private readonly sidesTouched = signal<boolean>(false);
  /** Eroarea inline afișată în foaie. */
  protected readonly error = signal<string>('');

  /** `true` cât timp numele e completat și suma pe părți se potrivește. */
  readonly valid = computed<boolean>(
    () => this.name().trim().length > 0 && !this.sidesMismatch(),
  );

  /** `true` pentru formele cu locuri pe părți (pătrat și dreptunghi). */
  protected readonly hasSides: Signal<boolean> = computed<boolean>(
    () => this.shape() === 'square' || this.shape() === 'rectangle',
  );

  /** Stepperii activi, în ordinea afișării. */
  protected readonly sideSteppers: Signal<readonly SideStepper[]> = computed<readonly SideStepper[]>(() => {
    const ro = this.ro.seating.configure;
    if (this.shape() === 'square') {
      return [
        { key: 'top', label: ro.sidesTop },
        { key: 'right', label: ro.sidesRight },
        { key: 'bottom', label: ro.sidesBottom },
        { key: 'left', label: ro.sidesLeft },
      ];
    }
    return [
      { key: 'top', label: ro.sidesTop },
      { key: 'bottom', label: ro.sidesBottom },
    ];
  });

  /** Suma locurilor alocate pe părți. */
  protected readonly sidesSum: Signal<number> = computed<number>(() =>
    this.sideCounts().reduce((total: number, count: number) => total + count, 0),
  );

  /** `true` când suma locurilor pe părți nu egalează numărul de locuri. */
  protected readonly sidesMismatch: Signal<boolean> = computed<boolean>(
    () => this.hasSides() && this.sidesSum() !== this.seats(),
  );

  /** Eticheta indicatorului de sumă, în limba activă. */
  protected readonly sidesSumLabel: Signal<string> = computed<string>(() => {
    const ro = this.ro.seating.configure;
    const template: string = this.sidesMismatch() ? ro.sidesSum : ro.sidesSumOk;
    return template.replace('{SUM}', String(this.sidesSum())).replace('{TOTAL}', String(this.seats()));
  });

  /** Variantele de formă, în limba activă. */
  protected readonly shapeOptions: Signal<readonly ShapeOption[]> = computed<readonly ShapeOption[]>(() => [
    { value: 'round', label: this.ro.seating.shape.round, icon: 'pi pi-circle' },
    { value: 'oval', label: this.ro.seating.shape.oval, icon: 'pi pi-ellipse' },
    { value: 'square', label: this.ro.seating.shape.square, icon: 'pi pi-stop' },
    { value: 'rectangle', label: this.ro.seating.shape.rectangle, icon: 'pi pi-minus' },
    { value: 'head', label: this.ro.seating.shape.head, icon: 'pi pi-bars' },
  ]);

  /** Invitații așezați ai mesei editate, în ordinea locurilor. */
  private readonly seatedGuests: Signal<readonly SeatingGuest[]> = computed<readonly SeatingGuest[]>(() => {
    const table: SeatingTable | null = this.data.table;
    if (table === null) {
      return [];
    }
    return this.store
      .allGuests()
      .filter((guest: SeatingGuest) => guest.assignment?.tableId === table.id)
      .sort((a: SeatingGuest, b: SeatingGuest) => (a.assignment?.seatIndex ?? 0) - (b.assignment?.seatIndex ?? 0));
  });

  /** Textul accesibil al mânerului sliderului. */
  protected readonly sliderPt = {
    handle: (): { 'aria-valuetext': string } => ({ 'aria-valuetext': String(this.seats()) }),
  };

  /** Textul accesibil al mânerului sliderului de spațiu. */
  protected readonly gapSliderPt = {
    handle: (): { 'aria-valuetext': string } => ({ 'aria-valuetext': `${this.seatGap()}%` }),
  };

  private saving = false;

  /** Actualizează numele. */
  protected onName(value: string): void {
    this.name.set(value);
    this.error.set('');
  }

  /** Alege forma mesei; contorii se rearanjează automat dacă forma are părți. */
  protected setShape(value: string): void {
    this.shape.set(value);
    this.sidesTouched.set(false);
    if (value === 'square' || value === 'rectangle') {
      this.sideCounts.set(this.autoSides(value, this.seats()));
    }
    this.error.set('');
  }

  /** Aplică locurile de pe slider; contorii urmează automat cât timp nu au fost atinși. */
  protected onSeatsValue(value: number): void {
    const clamped: number = this.clamp(value);
    this.seats.set(clamped);
    this.seatsDraft.set(clamped);
    if (!this.sidesTouched() && (this.shape() === 'square' || this.shape() === 'rectangle')) {
      this.sideCounts.set(this.autoSides(this.shape(), clamped));
    }
  }

  /** Contorii inițiali pentru forma mesei editate. */
  private initialSides(): readonly number[] {
    const table: SeatingTable | null = this.data.table;
    const seats: number = table?.seats ?? DEFAULT_TABLE_SEATS;
    const saved: readonly number[] | null = table?.layout?.sides ?? null;
    if (saved !== null && saved.length > 0) {
      return [...saved];
    }
    return this.autoSides(table?.shape ?? DEFAULT_TABLE_SHAPE, seats);
  }

  /** Distribuția automată a locurilor pe părțile formei date. */
  private autoSides(shape: string, seats: number): readonly number[] {
    if (shape === 'square') {
      const base: number = Math.floor(seats / 4);
      const rest: number = seats % 4;
      return Array.from({ length: 4 }, (_unused: unknown, index: number) => base + (index < rest ? 1 : 0));
    }
    return [Math.ceil(seats / 2), Math.floor(seats / 2)];
  }

  /** Valoarea unui contor pe poziția dată. */
  protected sideValue(index: number): number {
    return this.sideCounts()[index] ?? 0;
  }

  /** Schimbă un contor, păstrând intervalul 0..20. */
  protected setSide(index: number, value: number | null): void {
    const next: number =
      typeof value === 'number' && Number.isFinite(value)
        ? Math.min(MAX_SIDE_SEATS, Math.max(0, Math.round(value)))
        : 0;
    this.sideCounts.update((counts: readonly number[]) =>
      counts.map((count: number, at: number) => (at === index ? next : count)),
    );
    this.sidesTouched.set(true);
    this.error.set('');
  }

  /** Revine la distribuția automată a locurilor pe părți. */
  protected autoSidesReset(): void {
    this.sideCounts.set(this.autoSides(this.shape(), this.seats()));
    this.sidesTouched.set(false);
    this.error.set('');
  }

  /** Reține locurile tastate, fără a le aplica. */
  protected onDraftChange(value: number | null): void {
    this.seatsDraft.set(typeof value === 'number' && Number.isFinite(value) ? value : null);
  }

  /** Aplică schița la blur sau Enter; valorile invalide revin la ultima valoare. */
  protected commitDraft(event?: Event): void {
    const draft: number | null = this.seatsDraft();
    if (draft === null) {
      this.seatsDraft.set(this.seats());
      this.numberRef().writeValue(this.seats());
      const target = event?.target as HTMLInputElement | null;
      if (target) {
        target.value = String(this.seats());
      }
      return;
    }
    this.onSeatsValue(draft);
  }

  /** Aplică schița la tasta Enter. */
  protected onDraftKey(event: KeyboardEvent): void {
    if (event.key === 'Enter') {
      this.commitDraft(event);
    }
  }

  /** Aplică spațiul de pe slider. */
  protected onGapValue(value: number): void {
    const clamped: number = this.clampGap(value);
    this.seatGap.set(clamped);
    this.seatGapDraft.set(clamped);
  }

  /** Reține spațiul tastat, fără a-l aplica. */
  protected onGapDraftChange(value: number | null): void {
    this.seatGapDraft.set(typeof value === 'number' && Number.isFinite(value) ? value : null);
  }

  /** Aplică schița spațiului la blur sau Enter; valorile invalide revin la ultima valoare. */
  protected commitGapDraft(event?: Event): void {
    const draft: number | null = this.seatGapDraft();
    if (draft === null) {
      this.seatGapDraft.set(this.seatGap());
      this.gapRef().writeValue(this.seatGap());
      const target = event?.target as HTMLInputElement | null;
      if (target) {
        target.value = String(this.seatGap());
      }
      return;
    }
    this.onGapValue(draft);
  }

  /** Aplică schița spațiului la tasta Enter. */
  protected onGapKey(event: KeyboardEvent): void {
    if (event.key === 'Enter') {
      this.commitGapDraft(event);
    }
  }

  /** Validează și salvează; cere confirmare la reducerea locurilor cu invitați afectați. */
  async submit(): Promise<void> {
    if (this.saving) {
      return;
    }
    if (this.sidesMismatch()) {
      this.error.set(
        this.ro.seating.configure.sidesMismatch.replace('{TOTAL}', String(this.seats())),
      );
      return;
    }
    const name: string = this.name().trim();
    if (name.length === 0) {
      this.error.set(this.ro.seating.configure.nameRequired);
      return;
    }
    this.error.set('');
    const seats: number = this.clamp(this.seats());
    const affected: readonly SeatingGuest[] = this.seatedGuests().filter(
      (guest: SeatingGuest) => (guest.assignment?.seatIndex ?? 0) >= seats,
    );
    if (affected.length > 0) {
      const accepted: boolean = await this.confirm.confirm({
        title: this.ro.seating.configure.reduceTitle,
        message: `${this.ro.seating.configure.reduceMessage
          .replace('{N}', String(seats))
          .replace('{M}', String(affected.length))}\n${this.namesPreview(affected)}`,
        okLabel: this.ro.dialog.ok,
        cancelLabel: this.ro.dialog.no,
        danger: true,
      });
      if (!accepted) {
        return;
      }
      await this.persist(name, seats, true);
      return;
    }
    await this.persist(name, seats, false);
  }

  /** Trimite modificările, afișează erorile de validare inline și închide la succes. */
  private async persist(name: string, seats: number, confirmRemoval: boolean): Promise<void> {
    this.saving = true;
    const shape: string = this.shape();
    try {
      let tableId: number;
      if (this.data.table === null) {
        const eventId: number | null = this.eventContext.selectedId();
        if (eventId === null) {
          this.saving = false;
          return;
        }
        await this.store.createTable({
          eventId,
          name: name.length === 0 ? null : name,
          shape,
          seats,
        });
        tableId =
          this.store.tables().find((created: SeatingTable) => created.name === name)?.id ?? -1;
        if (tableId >= 0 && this.seatGap() !== DEFAULT_TABLE_SEAT_GAP) {
          await this.store.updateTable(tableId, { seatGap: this.seatGap() });
        }
        this.toast.success(this.ro.seating.toast.created);
      } else {
        tableId = this.data.table.id;
        await this.store.updateTable(tableId, {
          name,
          shape,
          seats,
          seatGap: this.seatGap(),
          confirmRemoval,
        });
        this.toast.success(this.ro.seating.toast.updated);
      }
      if (tableId >= 0 && this.sidesDirty()) {
        await this.store.setSides(tableId, [...this.sideCounts()]);
      }
      this.saving = false;
      void this.ref.close({ name, shape, seats, confirmRemoval });
    } catch (cause) {
      this.saving = false;
      if (isAppError(cause) && cause.kind === 'validation') {
        this.error.set(appErrorMessage(cause, this.ro));
        return;
      }
      this.toast.error(appErrorMessage(cause, this.ro));
    }
  }

  /** `true` când distribuția pe părți trebuie trimisă la salvare. */
  private sidesDirty(): boolean {
    if (!this.hasSides()) {
      return false;
    }
    const current: readonly number[] = this.sideCounts();
    const saved: readonly number[] | null = this.data.table?.layout?.sides ?? null;
    if (saved !== null) {
      return !this.sameCounts(saved, current);
    }
    return !this.sameCounts(this.autoSides(this.shape(), this.seats()), current);
  }

  /** `true` când cele două distribuții coincid termen cu termen. */
  private sameCounts(left: readonly number[], right: readonly number[]): boolean {
    return (
      left.length === right.length &&
      left.every((count: number, index: number) => count === right[index])
    );
  }

  /** Încadrează numărul de locuri în intervalul permis. */
  private clamp(value: number): number {
    if (!Number.isFinite(value)) {
      return this.seats();
    }
    return Math.min(MAX_SEATS, Math.max(MIN_SEATS, Math.round(value)));
  }

  /** Încadrează spațiul între locuri în intervalul permis. */
  private clampGap(value: number): number {
    if (!Number.isFinite(value)) {
      return this.seatGap();
    }
    return Math.min(MAX_GAP, Math.max(MIN_GAP, Math.round(value)));
  }

  /** Primele 5 nume, urmate de „+N” dacă mai sunt. */
  private namesPreview(guests: readonly SeatingGuest[]): string {
    const names: string = guests
      .slice(0, 5)
      .map((guest: SeatingGuest) => guest.displayName)
      .join(', ');
    const rest: number = guests.length - 5;
    return rest > 0
      ? `${names} ${this.ro.seating.editor.groupMore.replace('{N}', String(rest))}`
      : names;
  }
}