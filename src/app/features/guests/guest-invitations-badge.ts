import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { Tag } from 'primeng/tag';

import { Dict } from '../../core/i18n/dict';
import { I18nService } from '../../core/i18n/i18n.service';
import { Event, Invitation, Nomenclature } from '../../core/models';

/** Badge-urile de status ale invitațiilor unui invitat, citite din starea cache-uită. */
@Component({
  selector: 'app-guest-invitations-badge',
  imports: [Tag],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    :host {
      display: block;
    }
    .wt-guests__statuses {
      display: flex;
      gap: 0.3rem;
    }
  `,
  template: `
    <div class="wt-guests__statuses">
      @for (badge of badges(); track badge.label) {
        <p-tag [value]="badge.label" [severity]="badge.severity"></p-tag>
      }
    </div>
  `,
})
export class GuestInvitationsBadge {
  private readonly i18n: I18nService = inject(I18nService);

  protected get ro(): Dict {
    return this.i18n.dict();
  }

  /** Invitațiile încărcate pentru invitat. */
  readonly invitations = input.required<readonly Invitation[]>();

  /** Nomenclatorul de statusuri. */
  readonly statuses = input.required<readonly Nomenclature[]>();

  /** Evenimentele încărcate, pentru prefixarea numelui când nu e filtru pe eveniment. */
  readonly events = input.required<readonly Event[]>();

  /** Evenimentul selectat, sau `null` pentru „toate”. */
  readonly selectedEventId = input<number | null>(null);

  /** Statusurile invitațiilor relevante, unul pentru fiecare eveniment. */
  protected readonly badges = computed<readonly StatusBadge[]>(() => {
    const selected: number | null = this.selectedEventId();
    const invitations: readonly Invitation[] = this.invitations();
    const statuses: readonly Nomenclature[] = this.statuses();
    const events: readonly Event[] = this.events();

    const relevant: readonly Invitation[] =
      selected === null
        ? invitations
        : invitations.filter((invitation: Invitation) => invitation.eventId === selected);

    if (relevant.length === 0) {
      return [{ label: this.ro.guests.noInvited, severity: 'secondary' }];
    }

    return relevant.map((invitation: Invitation) => {
      const label: string =
        this.labelFor(statuses, invitation.statusId) || this.ro.guests.noInvited;
      const color: string | null = this.colorFor(statuses, invitation.statusId);
      const eventName: string =
        events.find((event: Event) => event.id === invitation.eventId)?.name ?? '';
      return {
        label: selected === null && eventName ? `${eventName}: ${label}` : label,
        severity: this.severityFromColor(color),
      };
    });
  });

  /** Întoarce eticheta unui status după identificator. */
  private labelFor(list: readonly Nomenclature[], id: number | null): string {
    if (id === null) {
      return '';
    }
    return list.find((item: Nomenclature) => item.id === id)?.label ?? '';
  }

  /** Întoarce culoarea unui status după identificator. */
  private colorFor(list: readonly Nomenclature[], id: number | null): string | null {
    if (id === null) {
      return null;
    }
    return list.find((item: Nomenclature) => item.id === id)?.color ?? null;
  }

  /** Determină severitatea `p-tag` în funcție de culoarea hex. */
  private severityFromColor(
    color: string | null,
  ): 'success' | 'info' | 'warn' | 'danger' | 'secondary' {
    if (color === null) {
      return 'secondary';
    }
    const hex: string = color.replace('#', '');
    if (hex.length !== 6) {
      return 'info';
    }
    const r: number = parseInt(hex.slice(0, 2), 16);
    const g: number = parseInt(hex.slice(2, 4), 16);
    const b: number = parseInt(hex.slice(4, 6), 16);
    if (g > r && g > b) {
      return 'success';
    }
    if (r > g && r > b) {
      return 'danger';
    }
    if (b > r && b > g) {
      return 'info';
    }
    return 'warn';
  }
}

/** Un badge de status pentru un invitat la un eveniment. */
interface StatusBadge {
  readonly label: string;
  readonly severity: 'success' | 'info' | 'warn' | 'danger' | 'secondary';
}
