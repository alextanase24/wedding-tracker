import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';

import { Event } from '../../../core/models';
import { EventContextService } from '../../../core/services/event-context.service';
import { formatEventDate } from '../../util/date.util';
import { Dict } from '../../../core/i18n/dict';
import { I18nService } from '../../../core/i18n/i18n.service';
import { DialogService } from '../../dialog/dialog.service';
import { BannerDialog, BannerDialogData } from './banner-dialog';

/**
 * Banner fixat sub bara de sus: arată evenimentul selectat (nume și dată),
 * cu „Schimbă” deschizând o foaie mică de comutare și o legătură spre pagina
 * Evenimente. Când nu există selecție, nu se randează deloc.
 */
@Component({
  selector: 'wt-event-banner',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './event-banner.html',
  styleUrl: './event-banner.css',
})
export class EventBanner {
  private readonly i18n: I18nService = inject(I18nService);

  protected get ro(): Dict {
    return this.i18n.dict();
  }
  private readonly eventContext: EventContextService = inject(EventContextService);
  private readonly dialogs: DialogService = inject(DialogService);

  /** Evenimentul selectat, sau `null` când nu este nimic selectat. */
  protected readonly event = computed<Event | null>(() => {
    const id: number | null = this.eventContext.selectedId();
    return this.eventContext.events().find((item: Event) => item.id === id) ?? null;
  });

  /** Data formatată a evenimentului selectat, sau `null` când lipsește. */
  protected readonly dateLabel = computed<string | null>(() => {
    const selected: Event | null = this.event();
    if (!selected?.date) {
      return null;
    }
    return formatEventDate(selected.date, selected.isEstimated);
  });

  /** Numele complet al evenimentului selectat (cu data), pentru atributul `title`. */
  protected readonly bannerTitle = computed<string>(() => {
    const selected: Event | null = this.event();
    const date: string | null = this.dateLabel();
    if (!selected) {
      return '';
    }
    return date ? `${selected.name} · ${date}` : selected.name;
  });

  /** Deschide foaia de comutare cu selecția curentă. */
  protected openSheet(): void {
    void this.dialogs.open<number | null, BannerDialogData>(BannerDialog, {
      heading: this.ro.eventBanner.sheetTitle,
      form: false,
      data: { selectedId: this.eventContext.selectedId() },
    });
  }
}
