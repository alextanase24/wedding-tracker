import { ChangeDetectionStrategy, Component, computed, inject, signal, Signal } from '@angular/core';
import { FormsModule } from '@angular/forms';

import { Dict } from '../../core/i18n/dict';
import { I18nService } from '../../core/i18n/i18n.service';
import { Nomenclature, SeatingGuest } from '../../core/models';
import { GuestsStore } from '../../core/guests.store';
import { SeatingStore } from '../../core/seating.store';
import { DialogRef, injectDialogRef } from '../../shared/dialog/dialog-ref';
import { seatInitials } from '../../shared/util/seating.util';

/** Datele foii „Alege invitat”. */
export interface SeatPickerData {
  readonly tableId: number;
  readonly seatIndex: number;
}

/** Conținutul foii de alegere a invitatului pentru un loc liber. */
@Component({
  selector: 'app-seat-picker-dialog',
  imports: [FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './seat-picker-dialog.html',
  styleUrl: './seat-picker-dialog.css',
})
export class SeatPickerDialog {
  private readonly i18n: I18nService = inject(I18nService);
  private readonly store: SeatingStore = inject(SeatingStore);
  private readonly guestsStore: GuestsStore = inject(GuestsStore);
  private readonly ref: DialogRef<number> = injectDialogRef<number>();

  protected get ro(): Dict {
    return this.i18n.dict();
  }

  /** Textul căutat în foaie. */
  protected readonly search = signal<string>('');

  /** Invitații neașezați, filtrați după text. */
  protected readonly results: Signal<readonly SeatingGuest[]> = computed<readonly SeatingGuest[]>(() => {
    const query: string = this.search().trim().toLocaleLowerCase();
    return this.store
      .allGuests()
      .filter(
        (guest: SeatingGuest) =>
          guest.assignment === null &&
          guest.statusCode !== 'declined' &&
          (query.length === 0 || guest.displayName.toLocaleLowerCase().includes(query)),
      );
  });

  constructor() {
    void this.guestsStore.ensureNomenclatures();
  }

  /** Alege invitatul și închide foaia cu identificatorul său. */
  protected choose(guest: SeatingGuest): void {
    void this.ref.close(guest.id);
  }

  /** Eticheta statusului invitației. */
  protected statusLabel(code: string): string {
    return (
      this.guestsStore.nomenclatures().statuses.find((item: Nomenclature) => item.code === code)
        ?.label ?? code
    );
  }

  /** Inițialele invitatului. */
  protected initials(guest: SeatingGuest): string {
    return seatInitials(guest.displayName, guest.plusOneOf !== null);
  }

  /** `trackBy` pentru rânduri. */
  protected trackGuest(_index: number, guest: SeatingGuest): number {
    return guest.id;
  }
}