import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  afterNextRender,
  Signal,
} from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { TooltipModule } from 'primeng/tooltip';

import { Dict } from '../../core/i18n/dict';
import { I18nService } from '../../core/i18n/i18n.service';
import { ApiService } from '../../core/api.service';
import { appErrorMessage } from '../../core/app-error';
import { EventContextService } from '../../core/services/event-context.service';
import { ConfirmService } from '../../core/services/confirm.service';
import { ShortcutService } from '../../core/services/shortcut.service';
import { ToastService } from '../../core/services/toast.service';
import { Event, EventDeleteOutcome } from '../../core/models';
import { DialogService } from '../../shared/dialog/dialog.service';
import { EventDialog, EventFormValue } from '../../shared/event-dialog/event-dialog';
import { formatEventDate } from '../../shared/util/date.util';

/** Sortează evenimentele după dată crescător; cele fără dată ajung la final. */
function compareByDate(a: Event, b: Event): number {
  if (!a.date && !b.date) {
    return a.name.localeCompare(b.name, 'ro', { sensitivity: 'base' });
  }
  if (!a.date) {
    return 1;
  }
  if (!b.date) {
    return -1;
  }
  return a.date.localeCompare(b.date);
}

/** Pagina Evenimente: listă sortată după dată și foaie de creare/editare. */
@Component({
  selector: 'app-events',
  imports: [TooltipModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './events.html',
  styleUrl: './events.css',
})
export class Events {
  private readonly i18n: I18nService = inject(I18nService);

  protected get ro(): Dict {
    return this.i18n.dict();
  }
  protected readonly eventContext: EventContextService = inject(EventContextService);
  protected readonly shortcuts: ShortcutService = inject(ShortcutService);

  private readonly api: ApiService = inject(ApiService);
  private readonly confirm: ConfirmService = inject(ConfirmService);
  private readonly toast: ToastService = inject(ToastService);
  private readonly route: ActivatedRoute = inject(ActivatedRoute);
  private readonly router: Router = inject(Router);
  private readonly dialogs: DialogService = inject(DialogService);

  /** Rândurile afișate, sortate după dată (fără dată la final). */
  protected readonly sortedEvents: Signal<readonly Event[]> = computed<readonly Event[]>(() =>
    [...this.eventContext.events()].sort(compareByDate),
  );

  /** Combinația afișată pentru crearea rapidă (mod+N). */
  protected readonly newKeyshortcuts: Signal<string> = computed<string>(() =>
    this.shortcuts.ariaKeyshortcuts({ key: 'n', mod: true }),
  );

  constructor() {
    this.registerShortcuts();
    // Adâncime de la ecranul de bun venit sau banner: `?new=1` deschide direct
    // foaia de creare a unui eveniment, după ce dialogul este disponibil.
    if (this.route.snapshot.queryParamMap.get('new') === '1') {
      afterNextRender(() => this.openCreate());
    }
  }

  /** Înregistrează scurtăturile paginii și le retrage la distrugere. */
  private registerShortcuts(): void {
    const unregister: (() => void)[] = [
      this.shortcuts.register({ key: 'n', mod: true }, () => this.openCreate()),
    ];
    inject(DestroyRef).onDestroy(() => {
      for (const off of unregister) {
        off();
      }
    });
  }

  /** Deschide foaia de creare. */
  protected openCreate(): void {
    void this.dialogs.open<EventFormValue>(EventDialog, {
      heading: this.ro.events.createTitle,
      data: { event: null },
    });
  }

  /** Deschide foaia de editare pentru un eveniment. */
  protected openEdit(event: Event): void {
    void this.dialogs.open<EventFormValue>(EventDialog, {
      heading: this.ro.events.editTitle,
      data: { event },
    });
  }

  /** Șterge un eveniment, cu confirmare; invitațiile atașate sunt eliminate. */
  protected async deleteEvent(event: Event): Promise<void> {
    const ok: boolean = await this.confirm.confirm({
      title: this.ro.events.deleteTitle,
      message: this.ro.events.deleteMessage,
      danger: true,
    });
    if (!ok) {
      return;
    }
    try {
      const outcome: EventDeleteOutcome = await this.api.eventsDelete(event.id);
      if (this.eventContext.selectedId() === event.id) {
        this.eventContext.clear();
        await this.router.navigate(['/dashboard']);
      }
      await this.eventContext.load();
      this.toast.success(this.deleteOutcomeText(outcome));
    } catch (cause) {
      // Rămânem pe rând: nimic nu a fost șters.
      this.toast.error(appErrorMessage(cause, this.ro));
    }
  }

  /** Textul de succes, cu numărul de invitații și al punctelor din program eliminate. */
  private deleteOutcomeText(outcome: EventDeleteOutcome): string {
    const parts: string[] = [this.unlinkedToast(outcome.unlinked)];
    if (outcome.itineraryItems > 0) {
      parts.push(this.itineraryToast(outcome.itineraryItems));
    }
    return parts.join(' ');
  }

  /** Textul cu numărul de puncte din program, la singular și plural. */
  private itineraryToast(count: number): string {
    const remainder: number = count % 100;
    let template: string;
    if (count === 1) {
      template = this.ro.events.deletedItineraryOne;
    } else if (remainder >= 2 && remainder <= 19) {
      template = this.ro.events.deletedItineraryFew;
    } else {
      template = this.ro.events.deletedItineraryMany;
    }
    return template.replace('{N}', String(count));
  }

  /** Textul de succes, cu numărul de invitațiile eliminate. */
  private unlinkedToast(unlinked: number): string {
    if (unlinked === 0) {
      return this.ro.events.deletedToast;
    }
    const template: string =
      unlinked === 1 ? this.ro.events.deletedToastOne : this.ro.events.deletedToastMany;
    return template.replace('{N}', String(unlinked));
  }

  /** Eticheta datei afișate pe rând, sau „Fără dată”. */
  protected dateLabel(event: Event): string {
    if (!event.date) {
      return this.ro.events.noDate;
    }
    return formatEventDate(event.date, event.isEstimated);
  }
}