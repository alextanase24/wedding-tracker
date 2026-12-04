import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';

import { Dict } from '../../../core/i18n/dict';
import { I18nService } from '../../../core/i18n/i18n.service';
import { EventContextService } from '../../../core/services/event-context.service';
import { DialogRef, injectDialogData, injectDialogRef } from '../../dialog/dialog-ref';
import { EventSelect } from '../event-select/event-select';

/** Datele foii de comutare: evenimentul selectat curent. */
export interface BannerDialogData {
  /** Identificatorul evenimentului selectat, sau `null` când lipsește. */
  readonly selectedId: number | null;
}

/** Conținutul foii de comutare a evenimentului; alegerea se aplică imediat. */
@Component({
  selector: 'app-banner-dialog',
  imports: [EventSelect],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './banner-dialog.css',
  template: `
    <div class="wt-banner__sheet-body">
      <wt-event-select
        [events]="eventContext.events()"
        [selectedId]="selectedId()"
        (selectedIdChange)="apply($event)"
      />
      <a class="wt-banner__new" href="/events?new=1" (click)="goToNewEvent($event)">
        <i class="pi pi-plus" aria-hidden="true"></i>
        {{ ro.eventBanner.addNew }}
      </a>
    </div>
  `,
})
export class BannerDialog {
  private readonly i18n: I18nService = inject(I18nService);
  private readonly ref: DialogRef<number | null> = injectDialogRef<number | null>();
  protected readonly eventContext: EventContextService = inject(EventContextService);
  private readonly router: Router = inject(Router);

  protected get ro(): Dict {
    return this.i18n.dict();
  }

  /** Selecția lucrată în foaie, preluată din datele dialogului. */
  protected readonly selectedId = signal<number | null>(
    injectDialogData<BannerDialogData>()?.selectedId ?? null,
  );

  /** Aplică imediat selecția din foaie și o închide cu id-ul ales. */
  protected apply(id: number | null): void {
    if (id === null) {
      return;
    }
    this.selectedId.set(id);
    this.eventContext.select(id);
    void this.ref.close(id);
  }

  /** Închide foaia, apoi navighează spre pagina Evenimente cu formularul nou. */
  protected goToNewEvent(click: MouseEvent): void {
    click.preventDefault();
    void this.ref.close(null);
    void this.router.navigate(['/events'], { queryParams: { new: '1' } });
  }
}
