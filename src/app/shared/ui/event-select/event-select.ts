import { ChangeDetectionStrategy, Component, computed, inject, input, model } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Select } from 'primeng/select';

import { Dict } from '../../../core/i18n/dict';
import { I18nService } from '../../../core/i18n/i18n.service';
import { Event } from '../../../core/models';
import { formatEventDate as formatEventDateUtil } from '../../util/date.util';

/**
 * Formatează data unui eveniment, cu prefixul „~” când data este doar
 * estimată. Delegă utilitarul partajat de date.
 */
export function formatEventDate(date: string | null | undefined, isEstimated: boolean): string {
  return formatEventDateUtil(date, isEstimated);
}

/** O opțiune a comutatorului de eveniment. */
export interface EventSelectOption {
  /** Identificatorul evenimentului; `null` pentru intrarea „Toate evenimentele”. */
  readonly value: number | null;
  /** Eticheta afișată. */
  readonly label: string;
}

/**
 * Comutator de eveniment partajat (banner, foi): un dropdown construit
 * din lista de evenimente. Când lista este goală, afișează un text și o
 * legătură către pagina Evenimente.
 */
@Component({
  selector: 'wt-event-select',
  imports: [FormsModule, Select, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './event-select.css',
  template: `
    @if (isEmpty()) {
      <span class="wt-event-select__empty">
        {{ ro.events.empty }}
        <a [routerLink]="['/events']">{{ ro.nav.events }}</a>
      </span>
    } @else {
      <p-select
        [filter]="true"
        [resetFilterOnHide]="true"
        styleClass="wt-event-select__control"
        panelStyleClass="wt-event-select__panel"
        [options]="options()"
        optionLabel="label"
        optionValue="value"
        [ngModel]="selectedId()"
        (ngModelChange)="onSelect($event)"
        [ariaLabel]="ro.nav.events"
        appendTo="body"
      />
    }
  `,
})
export class EventSelect {
  /** Lista evenimentelor disponibile. */
  readonly events = input<readonly Event[]>([]);

  /** `true` adaugă opțiunea „Toate evenimentele”; `false` (implicit) înseamnă mod eveniment unic. */
  readonly allowAll = input<boolean>(false);

  /** Evenimentul selectat după identificator, sau `null` când nu este nimic selectat. */
  readonly selectedId = model<number | null>(null);

  private readonly i18n: I18nService = inject(I18nService);

  protected get ro(): Dict {
    return this.i18n.dict();
  }

  /** `true` când nu există niciun eveniment: se arată starea goală. */
  protected readonly isEmpty = computed<boolean>(() => this.events().length === 0);

  /** Opțiunile dropdown-ului: evenimentele, cu „Toate” în față doar când e permis. */
  protected readonly options = computed<readonly EventSelectOption[]>(() => {
    const items: EventSelectOption[] = this.events().map((event: Event) => ({
      value: event.id,
      label: this.labelFor(event),
    }));
    if (this.allowAll()) {
      items.unshift({ value: null, label: this.ro.events.allEvents });
    }
    return items;
  });

  /** Propagă selecția făcută în dropdown. */
  protected onSelect(value: number | null): void {
    this.selectedId.set(value);
  }

  /** Eticheta unui eveniment: numele și data (cu „~” dacă e estimată). */
  private labelFor(event: Event): string {
    if (!event.date) {
      return event.name;
    }
    return `${event.name} · ${formatEventDate(event.date, event.isEstimated)}`;
  }
}
