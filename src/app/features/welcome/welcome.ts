import { ChangeDetectionStrategy, Component, inject } from '@angular/core';

import { EventContextService } from '../../core/services/event-context.service';
import { daysUntil, formatEventDate } from '../../shared/util/date.util';
import { Dict } from '../../core/i18n/dict';
import { Event } from '../../core/models';
import { I18nService } from '../../core/i18n/i18n.service';
import { DialogService } from '../../shared/dialog/dialog.service';
import { EventDialog, EventFormValue } from '../../shared/event-dialog/event-dialog';

/**
 * Ecranul de bun venit, randat de shell în locul conținutului când nu este
 * selectat niciun eveniment: grilă de carduri din care se alege evenimentul,
 * sau stare goală cu apel la acțiune către pagina Evenimente.
 */
@Component({
  selector: 'wt-welcome',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './welcome.html',
  styleUrl: './welcome.css',
})
export class Welcome {
  private readonly i18n: I18nService = inject(I18nService);

  protected get ro(): Dict {
    return this.i18n.dict();
  }
  protected readonly eventContext: EventContextService = inject(EventContextService);

  private readonly dialogs: DialogService = inject(DialogService);

  /** Selectează evenimentul apăsat; shell-ul preia apoi conducerea. */
  protected select(id: number): void {
    this.eventContext.select(id);
  }

  /** Deschide foaia de creare fără a părăsi pagina. */
  protected openCreate(): void {
    void this.dialogs.open<EventFormValue>(EventDialog, {
      heading: this.ro.events.createTitle,
      data: { event: null },
    });
  }

  /** Data formatată pentru card, sau text gol când evenimentul n-are dată. */
  protected dateLabel(date: string, isEstimated: boolean): string {
    return formatEventDate(date, isEstimated);
  }

  /** Zilele rămase până la eveniment; `null` pentru dată absentă sau trecută. */
  protected daysLabel(event: Event): string | null {
    if (!event.date) {
      return null;
    }
    const days: number | null = daysUntil(event.date);
    if (days === null || days < 0) {
      return null;
    }
    const template: string =
      days === 1 ? this.ro.welcome.daysLeftOne : this.ro.welcome.daysLeftMany;
    return template.replace('{N}', String(days));
  }
}
