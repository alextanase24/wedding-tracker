import {
  ChangeDetectionStrategy,
  Component,
  Signal,
  computed,
  effect,
  inject,
} from '@angular/core';
import { RouterLink } from '@angular/router';

import { DashboardStore, PlannedPaymentView } from '../../core/dashboard.store';
import { Dict } from '../../core/i18n/dict';
import { I18nService } from '../../core/i18n/i18n.service';
import { Event, Task } from '../../core/models';
import { EventContextService } from '../../core/services/event-context.service';
import { daysUntil, formatDate, formatEventDate } from '../../shared/util/date.util';
import { DialogService } from '../../shared/dialog/dialog.service';
import { GuestDialog, GuestFormValue } from '../../features/guests/guest-dialog/guest-dialog';
import { ExpenseDialog, ExpenseFormValue } from '../../features/budget/expense-dialog/expense-dialog';
import { TaskDialog, TaskFormValue } from '../../features/tasks/task-dialog/task-dialog';
import { Welcome } from '../welcome/welcome';

/**
 * Pagina Panou: fără eveniment selectat arată selectorul din bun venit; cu
 * eveniment selectat afișează antetul lui, carduri de rezumat și acțiunile
 * rapide.
 */
@Component({
  selector: 'app-dashboard',
  imports: [Welcome, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './dashboard.css',
  template: `
    @if (selectedEvent(); as event) {
      <section class="wt-module wt-dashboard">
        <header class="wt-dashboard__head">
          <p class="wt-dashboard__eyebrow">{{ ro.dashboard.eyebrow }}</p>
          <h1 class="wt-module__title">{{ event.name }}</h1>
        </header>

        <ul class="wt-dashboard__facts">
          <li class="wt-dashboard__fact">
            <i class="pi pi-calendar wt-dashboard__icon" aria-hidden="true"></i>
            <span class="wt-dashboard__label">{{ ro.dashboard.dateLabel }}</span>
            <span class="wt-dashboard__value">{{ dateLabel() ?? ro.dashboard.noDate }}</span>
          </li>

          @if (daysText(); as days) {
            <li class="wt-dashboard__fact">
              <i class="pi pi-clock wt-dashboard__icon" aria-hidden="true"></i>
              <span class="wt-dashboard__label">{{ ro.dashboard.daysLabel }}</span>
              <span class="wt-dashboard__value">{{ days }}</span>
            </li>
          }

          <li class="wt-dashboard__fact">
            <i class="pi pi-map-marker wt-dashboard__icon" aria-hidden="true"></i>
            <span class="wt-dashboard__label">{{ ro.dashboard.locationLabel }}</span>
            <span class="wt-dashboard__value">
              {{ event.location || ro.dashboard.noLocation }}
            </span>
          </li>

          @if (guestsCount() !== null) {
            <li class="wt-dashboard__fact">
              <i class="pi pi-users wt-dashboard__icon" aria-hidden="true"></i>
              <span class="wt-dashboard__label">{{ ro.dashboard.guestsLabel }}</span>
              <span class="wt-dashboard__value">{{ guestsCount() }}</span>
            </li>
          }
        </ul>

        <div class="wt-dashboard__cards">
          <article class="wt-dashboard__card">
            <a class="wt-dashboard__card-head" routerLink="/guests">
              <i class="pi pi-users wt-dashboard__icon" aria-hidden="true"></i>
              <span class="wt-dashboard__card-title">{{ ro.dashboard.cards.guestsTitle }}</span>
            </a>
            @if (emptyCards().guests) {
              <p class="wt-dashboard__empty">{{ ro.dashboard.cards.guestsEmpty }}</p>
              <button type="button" class="wt-button wt-button--ghost" (click)="openGuest()">
                <i class="pi pi-plus" aria-hidden="true"></i>
                {{ ro.dashboard.cards.guestsEmptyCta }}
              </button>
            } @else {
              <p class="wt-dashboard__card-metric">
                <strong>{{ guests().invited }}</strong> {{ ro.dashboard.cards.invited }}
              </p>
              <ul class="wt-dashboard__tags">
                @for (status of statuses(); track status.id) {
                  @if (countFor(status.id); as count) {
                    <li
                      class="wt-dashboard__tag"
                      [style.--tag-color]="status.color"
                    >{{ status.label }} · {{ count }}</li>
                  }
                }
              </ul>
              @if (guests().overdueReminders > 0) {
                <p class="wt-dashboard__note wt-dashboard__note--warn">
                  <i class="pi pi-flag" aria-hidden="true"></i>
                  {{ guests().overdueReminders }} {{ ro.dashboard.cards.remindersOverdue }}
                </p>
              }
            }
          </article>

          <article class="wt-dashboard__card">
            <a class="wt-dashboard__card-head" routerLink="/budget">
              <i class="pi pi-wallet wt-dashboard__icon" aria-hidden="true"></i>
              <span class="wt-dashboard__card-title">{{ ro.dashboard.cards.budgetTitle }}</span>
            </a>
            @if (emptyCards().budget) {
              <p class="wt-dashboard__empty">{{ ro.dashboard.cards.budgetEmpty }}</p>
              <button type="button" class="wt-button wt-button--ghost" (click)="openExpense()">
                <i class="pi pi-plus" aria-hidden="true"></i>
                {{ ro.dashboard.cards.budgetEmptyCta }}
              </button>
            } @else {
              <ul class="wt-dashboard__totals">
                <li>
                  <span class="wt-dashboard__label">{{ ro.budget.totalsEstimated }}</span>
                  <span class="wt-dashboard__value">{{ budget().estimatedText }}</span>
                </li>
                <li>
                  <span class="wt-dashboard__label">{{ ro.budget.totalsActual }}</span>
                  <span class="wt-dashboard__value">{{ budget().actualText }}</span>
                </li>
                <li>
                  <span class="wt-dashboard__label">{{ ro.budget.totalsPaid }}</span>
                  <span class="wt-dashboard__value">{{ budget().paidText }}</span>
                </li>
                <li>
                  <span class="wt-dashboard__label">{{ ro.budget.totalsRemaining }}</span>
                  <span class="wt-dashboard__value">{{ budget().remainingText }}</span>
                </li>
              </ul>
              <h3 class="wt-dashboard__card-sub">{{ ro.dashboard.cards.upcomingPayments }}</h3>
              @if (budget().nextPayments.length > 0) {
                <ul class="wt-dashboard__list">
                  @for (row of budget().nextPayments; track row.payment.id) {
                    <li class="wt-dashboard__list-row">
                      <span class="wt-dashboard__list-main">{{ paymentLabel(row) }}</span>
                      <span class="wt-dashboard__list-amount">{{ row.amountText }}</span>
                      @if (row.overdue) {
                        <span class="wt-dashboard__badge">{{ ro.dashboard.cards.overdue }}</span>
                      }
                    </li>
                  }
                </ul>
              } @else {
                <p class="wt-dashboard__muted">{{ ro.dashboard.cards.noUpcoming }}</p>
              }
            }
          </article>

          <article class="wt-dashboard__card">
            <a class="wt-dashboard__card-head" routerLink="/gifts">
              <i class="pi pi-gift wt-dashboard__icon" aria-hidden="true"></i>
              <span class="wt-dashboard__card-title">{{ ro.dashboard.cards.giftsTitle }}</span>
            </a>
            @if (gifts().empty) {
              <p class="wt-dashboard__empty">{{ ro.dashboard.cards.giftsEmpty }}</p>
              <a class="wt-button wt-button--ghost" routerLink="/gifts">
                <i class="pi pi-gift" aria-hidden="true"></i>
                {{ ro.dashboard.cards.giftsEmptyCta }}
              </a>
            } @else {
              <p class="wt-dashboard__card-metric">
                <strong>{{ gifts().moneyTotalText }}</strong>
                <span>{{ ro.dashboard.cards.giftsMoneyLabel }}</span>
              </p>
              <ul class="wt-dashboard__totals">
                <li>
                  <span class="wt-dashboard__label">{{ ro.budget.totalsActual }}</span>
                  <span class="wt-dashboard__value">{{ gifts().actualText }}</span>
                </li>
                <li>
                  <span class="wt-dashboard__label">{{ ro.budget.totalsPaid }}</span>
                  <span class="wt-dashboard__value">{{ gifts().paidText }}</span>
                </li>
                <li>
                  <span class="wt-dashboard__label">{{ ro.dashboard.cards.giftsDifference }}</span>
                  <span class="wt-dashboard__value">{{ gifts().differenceText }}</span>
                </li>
                <li>
                  <span class="wt-dashboard__label">{{ ro.gifts.totalsCount }}</span>
                  <span class="wt-dashboard__value">{{ gifts().giftsCount }}</span>
                </li>
              </ul>
              <p class="wt-dashboard__note" [class.wt-dashboard__note--warn]="!gifts().covered">
                <i
                  class="pi"
                  [class.pi-check-circle]="gifts().covered"
                  [class.pi-exclamation-triangle]="!gifts().covered"
                  aria-hidden="true"
                ></i>
                @if (gifts().covered) {
                  {{ ro.dashboard.cards.giftsCovered }}
                } @else {
                  {{ giftsRemaining(gifts().differenceText) }}
                }
              </p>
            }
          </article>

          <article class="wt-dashboard__card">
            <a class="wt-dashboard__card-head" routerLink="/tasks">
              <i class="pi pi-check-square wt-dashboard__icon" aria-hidden="true"></i>
              <span class="wt-dashboard__card-title">{{ ro.dashboard.cards.tasksTitle }}</span>
            </a>
            @if (emptyCards().tasks) {
              <p class="wt-dashboard__empty">{{ ro.dashboard.cards.tasksEmpty }}</p>
              <button type="button" class="wt-button wt-button--ghost" (click)="openTask()">
                <i class="pi pi-plus" aria-hidden="true"></i>
                {{ ro.dashboard.cards.tasksEmptyCta }}
              </button>
            } @else {
              <ul class="wt-dashboard__totals wt-dashboard__totals--counts">
                <li>
                  <span class="wt-dashboard__label">{{ ro.dashboard.cards.openLabel }}</span>
                  <span class="wt-dashboard__value">{{ tasks().open }}</span>
                </li>
                <li>
                  <span class="wt-dashboard__label">{{ ro.tasks.overdueLabel }}</span>
                  <span class="wt-dashboard__value">{{ tasks().overdue }}</span>
                </li>
                <li>
                  <span class="wt-dashboard__label">{{ ro.tasks.statusDone }}</span>
                  <span class="wt-dashboard__value">{{ tasks().done }}</span>
                </li>
              </ul>
              <h3 class="wt-dashboard__card-sub">{{ ro.dashboard.cards.nextTasks }}</h3>
              @if (tasks().next.length > 0) {
                <ul class="wt-dashboard__list">
                  @for (task of tasks().next; track task.id) {
                    <li class="wt-dashboard__list-row">
                      <span class="wt-dashboard__list-main">{{ task.title }}</span>
                      <span class="wt-dashboard__list-amount">{{ dueLabel(task) }}</span>
                      @if (task.overdue) {
                        <span class="wt-dashboard__badge">{{ ro.dashboard.cards.overdue }}</span>
                      }
                    </li>
                  }
                </ul>
              } @else {
                <p class="wt-dashboard__muted">{{ ro.dashboard.cards.noUpcoming }}</p>
              }
            }
          </article>
        </div>

        <nav class="wt-dashboard__links-block" [attr.aria-label]="ro.dashboard.quickLinks">
          <h2 class="wt-dashboard__links-title">{{ ro.dashboard.quickLinks }}</h2>
          <ul class="wt-dashboard__links">
            <li>
              <a class="wt-dashboard__link" routerLink="/guests">
                <i class="pi pi-users wt-dashboard__icon" aria-hidden="true"></i>
                <span class="wt-dashboard__link-label">{{ ro.nav.guests }}</span>
              </a>
            </li>
            <li>
              <a class="wt-dashboard__link" routerLink="/invitations">
                <i class="pi pi-envelope wt-dashboard__icon" aria-hidden="true"></i>
                <span class="wt-dashboard__link-label">{{ ro.nav.invitations }}</span>
              </a>
            </li>
            <li>
              <a class="wt-dashboard__link" routerLink="/events">
                <i class="pi pi-calendar-plus wt-dashboard__icon" aria-hidden="true"></i>
                <span class="wt-dashboard__link-label">{{ ro.nav.events }}</span>
              </a>
            </li>
          </ul>
        </nav>
      </section>
    } @else {
      <wt-welcome />
    }
  `,
})
export class Dashboard {
  private readonly i18n: I18nService = inject(I18nService);
  private readonly dialogs: DialogService = inject(DialogService);
  protected readonly store: DashboardStore = inject(DashboardStore);
  protected readonly eventContext: EventContextService = inject(EventContextService);

  protected get ro(): Dict {
    return this.i18n.dict();
  }

  /** Evenimentul selectat, dacă încă există în lista încărcată. */
  protected readonly selectedEvent: Signal<Event | null> = computed<Event | null>(() => {
    const id: number | null = this.eventContext.selectedId();
    return this.eventContext.events().find((event: Event) => event.id === id) ?? null;
  });

  /** Data formatată, cu „~” când este estimată. */
  protected readonly dateLabel: Signal<string | null> = computed<string | null>(() => {
    const event: Event | null = this.selectedEvent();
    return event?.date
      ? formatEventDate(event.date, event.isEstimated)
      : null;
  });

  /** Zilele rămase până la eveniment; eticheta de eveniment încheiat pentru date trecute. */
  protected readonly daysText: Signal<string | null> = computed<string | null>(() => {
    const event: Event | null = this.selectedEvent();
    if (!event?.date) {
      return null;
    }
    const days: number | null = daysUntil(event.date);
    if (days === null) {
      return null;
    }
    return days < 0 ? this.ro.dashboard.pastLabel : String(days);
  });

  /** Numărul de invitați; `null` cât timp se încarcă sau a eșuat încărcarea. */
  protected readonly guestsCount: Signal<number | null> = computed<number | null>(() => {
    if (this.store.loading() || this.store.error() !== null) {
      return null;
    }
    return this.store.guests().invited;
  });

  protected readonly guests = this.store.guests;
  protected readonly budget = this.store.budget;
  protected readonly gifts = this.store.gifts;
  protected readonly tasks = this.store.tasks;
  protected readonly emptyCards = this.store.emptyCards;
  protected readonly statuses = this.store.statuses;

  constructor() {
    effect(() => {
      const event: Event | null = this.selectedEvent();
      if (event) {
        void this.store.load();
      }
    });
  }

  /** Numărul de invitați cu statusul dat; `null` când nu există. */
  protected countFor(statusId: number): number | null {
    const count: number | undefined = this.guests().counts.get(statusId);
    return count === undefined ? null : count;
  }

  /** Eticheta unei plăți planificate: scadența sau textul de plată. */
  protected paymentLabel(row: PlannedPaymentView): string {
    return row.payment.dueOn
      ? formatDate(row.payment.dueOn)
      : this.ro.budget.noDueDate;
  }

  /** Textul sumei rămase de acoperit. */
  protected giftsRemaining(amount: string): string {
    return this.ro.dashboard.cards.giftsRemaining.replace('{AMOUNT}', amount);
  }

  /** Scadența unei sarcini, formatată sau text gol când lipsește. */
  protected dueLabel(task: Task): string {
    return task.dueOn ? formatDate(task.dueOn) : this.ro.tasks.bucket.noDue;
  }

  /** Deschide foaia de creare invitat, cu evenimentul selectat pre-bifat. */
  protected openGuest(): void {
    const id: number | null = this.eventContext.selectedId();
    void this.dialogs
      .open<GuestFormValue>(GuestDialog, {
        heading: this.ro.guests.createTitle,
        data: { guest: null, defaultEventIds: id !== null ? [id] : [] },
      })
      .then(() => this.store.load());
  }

  /** Deschide foaia de creare cheltuială, cu evenimentul selectat presetat. */
  protected openExpense(): void {
    void this.dialogs
      .open<ExpenseFormValue>(ExpenseDialog, {
        heading: this.ro.budget.createTitle,
        data: { expense: null, defaultEventId: this.eventContext.selectedId() },
      })
      .then(() => this.store.load());
  }

  /** Deschide foaia de creare sarcină, cu evenimentul selectat presetat. */
  protected openTask(): void {
    void this.dialogs
      .open<TaskFormValue>(TaskDialog, {
        heading: this.ro.tasks.createTitle,
        data: { task: null, defaultEventId: this.eventContext.selectedId() },
      })
      .then(() => this.store.load());
  }
}
