import { ChangeDetectionStrategy, Component, computed, inject, Signal } from '@angular/core';

import { Dict } from '../../core/i18n/dict';
import { I18nService } from '../../core/i18n/i18n.service';
import { SeatingTable } from '../../core/models';
import { SeatingStore } from '../../core/seating.store';
import { DialogRef, injectDialogData, injectDialogRef } from '../../shared/dialog/dialog-ref';

/** Datele foii de mutare la altă masă. */
export interface MoveTableData {
  readonly guestId: number;
  readonly currentTableId: number | null;
}

/** Conținutul foii de alegere a mesei țintă. */
@Component({
  selector: 'app-move-table-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './move-table-dialog.html',
  styleUrl: './move-table-dialog.css',
})
export class MoveTableDialog {
  private readonly i18n: I18nService = inject(I18nService);
  private readonly store: SeatingStore = inject(SeatingStore);
  private readonly ref: DialogRef<number> = injectDialogRef<number>();
  private readonly data: MoveTableData = injectDialogData<MoveTableData>() ?? {
    guestId: 0,
    currentTableId: null,
  };

  protected get ro(): Dict {
    return this.i18n.dict();
  }

  /** Mesele cu locuri libere, în afară de cea curentă. */
  protected readonly tables: Signal<readonly SeatingTable[]> = computed<readonly SeatingTable[]>(() =>
    this.store
      .tables()
      .filter(
        (table: SeatingTable) =>
          table.id !== this.data.currentTableId && table.seatedCount < table.seats,
      ),
  );

  /** Alege masa țintă și închide foaia. */
  protected choose(table: SeatingTable): void {
    void this.ref.close(table.id);
  }

  /** Raportul locurilor ocupate. */
  protected ratio(table: SeatingTable): string {
    return this.ro.seating.card.ratio
      .replace('{SEATED}', String(table.seatedCount))
      .replace('{SEATS}', String(table.seats));
  }

  /** Eticheta formei mesei. */
  protected shapeLabel(shape: string): string {
    return this.ro.seating.shape[shape as keyof Dict['seating']['shape']] ?? shape;
  }

  /** `trackBy` pentru mese. */
  protected trackTable(_index: number, table: SeatingTable): number {
    return table.id;
  }
}