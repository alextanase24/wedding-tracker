import { DragDropModule } from '@angular/cdk/drag-drop';
import { ChangeDetectionStrategy, Component, inject, input, output, signal } from '@angular/core';
import { Timeline } from 'primeng/timeline';
import { TooltipModule } from 'primeng/tooltip';

import { Dict } from '../../../core/i18n/dict';
import { I18nService } from '../../../core/i18n/i18n.service';
import { ItineraryRow } from '../../../core/itinerary.store';
import { ItineraryItem } from '../../../core/models';
import { DragReorder, DragReorderEvent } from '../../../shared/ui/drag-reorder/drag-reorder';
import { DATE_EMPTY } from '../../../shared/util/date.util';

/** Cererea meniului contextual al unui rând. */
export interface RowMenuRequest {
  /** Evenimentul de click, pentru poziționarea meniului. */
  readonly event: MouseEvent;
  /** Punctul rândului. */
  readonly item: ItineraryItem;
}

/** Cronologia punctelor unei zile, cu reordonare, note și meniul de rând. */
@Component({
  selector: 'wt-itinerary-timeline',
  imports: [DragDropModule, DragReorder, Timeline, TooltipModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './itinerary-timeline.html',
  styleUrl: './itinerary-timeline.css',
})
export class ItineraryTimeline {
  private readonly i18n: I18nService = inject(I18nService);

  protected get ro(): Dict {
    return this.i18n.dict();
  }

  /** Rândurile zilei, cu indiciul de ordine. */
  readonly rows = input.required<readonly ItineraryRow[]>();

  /** Identificatorii rândurilor, în ordinea de afișare. */
  readonly ids = input<readonly number[]>([]);

  /** Emis după o mutare, cu ordinea nouă a listei vizibile. */
  readonly itemMoved = output<DragReorderEvent>();

  /** Emis la deschiderea meniului de rând. */
  readonly rowMenuRequest = output<RowMenuRequest>();

  /** Notele deschise, ca set de identificatori. */
  private readonly openNotesState = signal<ReadonlySet<number>>(new Set<number>());

  /** Ora afișată în coloana din stânga; „—” când lipsește. */
  protected timeText(startTime: string | null): string {
    return startTime ?? DATE_EMPTY;
  }

  /** `true` când notele punctului sunt deschise. */
  protected notesOpen(id: number): boolean {
    return this.openNotesState().has(id);
  }

  /** Deschide sau închide notele unui punct. */
  protected toggleNotes(id: number): void {
    this.openNotesState.update((current: ReadonlySet<number>) => {
      const next = new Set<number>(current);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }

  /** Eticheta ARIA a unui card: titlul și poziția din listă. */
  protected cardLabel(row: ItineraryRow): string {
    const rows: readonly ItineraryRow[] = this.rows();
    return this.ro.itinerary.cardLabel
      .replace('{TITLE}', row.item.title)
      .replace('{N}', String(rows.indexOf(row) + 1))
      .replace('{M}', String(rows.length));
  }

  /** Redă meniul contextual pentru rândul cerut. */
  protected requestRowMenu(event: MouseEvent, item: ItineraryItem): void {
    this.rowMenuRequest.emit({ event, item });
  }
}
