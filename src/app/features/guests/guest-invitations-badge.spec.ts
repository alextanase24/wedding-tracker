import { ComponentFixture, TestBed } from '@angular/core/testing';
import { providePrimeNG } from 'primeng/config';

import { RO } from '../../core/i18n/ro';
import { Event, Invitation, Nomenclature } from '../../core/models';
import { THEME_OPTIONS, WEDDING_PRESET } from '../../core/theme/theme.config';
import { GuestInvitationsBadge } from './guest-invitations-badge';

/** Testele badge-urilor de status ale invitațiilor unui invitat. */
describe('GuestInvitationsBadge', () => {
  let fixture: ComponentFixture<GuestInvitationsBadge>;

  const CONFIRMED: Nomenclature = {
    id: 9,
    kind: 'invitation_status',
    code: 'confirmed',
    label: 'Confirmat',
    color: '#00ff00',
    sortOrder: 1,
    isSystem: true,
    deletedAt: null,
    usageCount: 0,
  };

  const EVENTS: readonly Event[] = [
    { id: 5, name: 'Cununie', date: '2026-06-01', location: null, isEstimated: false },
    { id: 6, name: 'Petrecere', date: null, location: null, isEstimated: false },
  ];

  /** O invitație minimală pentru invitatul și evenimentul dat. */
  function invitation(guestId: number, eventId: number, statusId: number | null): Invitation {
    return {
      id: eventId,
      guestId,
      eventId,
      statusId: statusId ?? 0,
      channelId: null,
      sentOn: null,
      respondedOn: null,
      remindOn: null,
      notes: null,
      deletedAt: null,
    };
  }

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [providePrimeNG({ theme: { preset: WEDDING_PRESET, options: THEME_OPTIONS } })],
    });
    fixture = TestBed.createComponent(GuestInvitationsBadge);
  });

  /** Montează componenta cu invitațiile date. */
  function render(
    invitations: readonly Invitation[],
    statuses: readonly Nomenclature[],
    selectedEventId: number | null,
  ): void {
    fixture.componentRef.setInput('invitations', invitations);
    fixture.componentRef.setInput('statuses', statuses);
    fixture.componentRef.setInput('events', EVENTS);
    fixture.componentRef.setInput('selectedEventId', selectedEventId);
    fixture.detectChanges();
  }

  /** Textele badge-urilor afișate. */
  function labels(): string[] {
    const tags = Array.from(fixture.nativeElement.querySelectorAll('p-tag')) as Element[];
    return tags.map((tag: Element) => (tag.textContent ?? '').trim());
  }

  it('fără invitații afișează eticheta de neinvitat', () => {
    render([], [CONFIRMED], null);

    expect(labels()).toEqual([RO.guests.noInvited]);
  });

  it('prefixează numele evenimentului când nu e selectat unul singur', () => {
    render([invitation(1, 5, 9)], [CONFIRMED], null);

    expect(labels()).toEqual(['Cununie: Confirmat']);
  });

  it('cu eveniment selectat arată doar statusul, fără prefix', () => {
    render([invitation(1, 5, 9), invitation(1, 6, 9)], [CONFIRMED], 5);

    expect(labels()).toEqual(['Confirmat']);
  });

  it('un status necunoscut cade pe eticheta de neinvitat', () => {
    render([invitation(1, 5, 99)], [CONFIRMED], 5);

    expect(labels()).toEqual([RO.guests.noInvited]);
  });
});
