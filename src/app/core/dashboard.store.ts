import { Injectable, Signal, computed, effect, inject, signal } from '@angular/core';

import { ApiService } from './api.service';
import { appErrorMessage } from './app-error';
import { CurrencyService } from './currency.service';
import { I18nService } from './i18n/i18n.service';
import { NomenclatureStore } from './nomenclature.store';
import { EventContextService } from './services/event-context.service';
import {
  Event,
  Expense,
  ExpensePayment,
  ExpenseTotals,
  GiftSummary,
  Guest,
  Invitation,
  Nomenclature,
  Task,
  TaskSummary,
} from './models';
import { daysUntil, formatEventDate } from '../shared/util/date.util';
import { DEFAULT_CURRENCY, formatMoney } from '../shared/util/money.util';

/** Tipurile de nomenclator folosite de panou. */
export const DASHBOARD_KINDS = {
  invitationStatus: 'invitation_status',
} as const;

/** Codurile de status care fac o invitație scadentă la memento. */
const DUE_STATUS_CODES: ReadonlySet<string> = new Set<string>(['sent', 'unconfirmed']);

/** Numărul maxim de plăți planificate și sarcini deschise afișate. */
const UPCOMING_LIMIT = 3;

/** Totalurile goale, folosite înainte de prima încărcare. */
const EMPTY_TOTALS: ExpenseTotals = { estimated: 0, actual: 0, paid: 0, remaining: 0 };

/** Sumarul gol al cadourilor, folosit înainte de prima încărcare. */
const EMPTY_GIFT_SUMMARY: GiftSummary = {
  moneyTotal: 0,
  giftsCount: 0,
};

/** Sumarul gol al sarcinilor, folosit înainte de prima încărcare. */
const EMPTY_TASK_SUMMARY: TaskSummary = {
  open: 0,
  overdue: 0,
  done: 0,
  dueNext7Days: 0,
  upcoming: [],
};

/** O plată planificată, cu suma formatată și marcajul de restanță. */
export interface PlannedPaymentView {
  /** Plata. */
  readonly payment: ExpensePayment;
  /** Suma, formatată în moneda activă. */
  readonly amountText: string;
  /** `true` când scadența este înainte de azi. */
  readonly overdue: boolean;
}

/** Sumarul invitaților pentru evenimentul selectat. */
export interface DashboardGuestsView {
  /** Numărul total de invitați. */
  readonly invited: number;
  /** Numărul de invitați, unul pentru fiecare status. */
  readonly counts: ReadonlyMap<number, number>;
  /** Numărul de mementouri scadente. */
  readonly overdueReminders: number;
}

/** Sumarul cadourilor pentru evenimentul selectat, raportat la cheltuieli. */
export interface DashboardGiftsView {
  /** Suma plicurilor, în subunități. */
  readonly moneyTotal: number;
  /** Suma plicurilor, formatată. */
  readonly moneyTotalText: string;
  /** Numărul cadourilor. */
  readonly giftsCount: number;
  /** Suma cheltuielilor reale, în subunități. */
  readonly actual: number;
  /** Suma cheltuielilor plătite, în subunități. */
  readonly paid: number;
  /** Diferența plicuri − real, în subunități. */
  readonly difference: number;
  /** Diferența, formatată. */
  readonly differenceText: string;
  /** Suma cheltuielilor reale, formatată. */
  readonly actualText: string;
  /** Suma cheltuielilor plătite, formatată. */
  readonly paidText: string;
  /** `true` când plicurile acoperă cheltuielile reale. */
  readonly covered: boolean;
  /** `true` când nu există cadouri. */
  readonly empty: boolean;
}

/** Sumarul bugetului pentru evenimentul selectat. */
export interface DashboardBudgetView {
  /** Suma estimată, în subunități. */
  readonly estimated: number;
  /** Suma actuală, în subunități. */
  readonly actual: number;
  /** Suma plătită, în subunități. */
  readonly paid: number;
  /** Suma rămasă, în subunități. */
  readonly remaining: number;
  /** Suma estimată, formatată. */
  readonly estimatedText: string;
  /** Suma actuală, formatată. */
  readonly actualText: string;
  /** Suma plătită, formatată. */
  readonly paidText: string;
  /** Suma rămasă, formatată. */
  readonly remainingText: string;
  /** Următoarele trei plăți planificate, după scadență. */
  readonly nextPayments: readonly PlannedPaymentView[];
}

/** Sumarul sarcinilor pentru evenimentul selectat. */
export interface DashboardTasksView {
  /** Sarcini deschise. */
  readonly open: number;
  /** Sarcini deschise restante. */
  readonly overdue: number;
  /** Sarcini finalizate. */
  readonly done: number;
  /** Următoarele trei sarcini deschise, după scadență. */
  readonly next: readonly Task[];
}

/** Antetul evenimentului selectat, cu data și zilele rămase. */
export interface DashboardEventView {
  /** Identificatorul evenimentului. */
  readonly id: number;
  /** Numele evenimentului. */
  readonly name: string;
  /** Data formatată, cu `~` când este estimată; `null` când lipsește. */
  readonly dateText: string | null;
  /** Locația; `null` când lipsește. */
  readonly location: string | null;
  /** `true` când evenimentul nu are dată. */
  readonly undated: boolean;
  /** `true` când data a trecut. */
  readonly past: boolean;
  /** Zilele rămase până la eveniment; `null` când nu se calculează. */
  readonly daysLeft: number | null;
}

/** Marcajele de card gol, pentru a afișa CTA în loc de date. */
export interface DashboardEmptyFlags {
  /** `true` când nu există invitați. */
  readonly guests: boolean;
  /** `true` când nu există cheltuieli. */
  readonly budget: boolean;
  /** `true` când nu există sarcini. */
  readonly tasks: boolean;
}

/**
 * Starea reacțivă a panoului: agregă pentru evenimentul selectat invitații,
 * bugetul (totaluri plus următoarele trei plăți planificate) și sarcinile
 * (sumar plus următoarele trei deschise), expune antetul evenimentului și
 * marcaje de card gol. Nu apelează IPC în afara încărcării.
 */
@Injectable({ providedIn: 'root' })
export class DashboardStore {
  private readonly api: ApiService = inject(ApiService);
  private readonly eventContext: EventContextService = inject(EventContextService);
  private readonly currency: CurrencyService = inject(CurrencyService);
  private readonly i18n: I18nService = inject(I18nService);
  private readonly nomenclatureStore: NomenclatureStore = inject(NomenclatureStore);

  private readonly eventsState = signal<readonly Event[]>([]);
  private readonly guestsState = signal<readonly Guest[]>([]);
  private readonly invitationsState = signal<readonly Invitation[]>([]);
  private readonly totalsState = signal<ExpenseTotals>(EMPTY_TOTALS);
  private readonly giftsSummaryState = signal<GiftSummary>(EMPTY_GIFT_SUMMARY);
  private readonly expensesState = signal<readonly Expense[]>([]);
  private readonly paymentsState = signal<readonly ExpensePayment[]>([]);
  private readonly tasksSummaryState = signal<TaskSummary>(EMPTY_TASK_SUMMARY);
  private readonly statusesState = signal<readonly Nomenclature[]>([]);
  private readonly loadingState = signal<boolean>(false);
  private readonly errorState = signal<string | null>(null);

  /** Tokenul ultimei încărcări, ca un răspuns vechi să nu suprascrie rezultate noi. */
  private loadToken = 0;

  /** `true` în timpul unei încărcări. */
  readonly loading: Signal<boolean> = this.loadingState.asReadonly();
  /** Mesajul de eroare în română, sau `null`. */
  readonly error: Signal<string | null> = this.errorState.asReadonly();

  /** Evenimentul selectat, sau `null` când nu este nimic selectat. */
  readonly selectedEvent: Signal<Event | null> = computed<Event | null>(() => {
    const id: number | null = this.eventContext.selectedId();
    return this.eventsState().find((event: Event) => event.id === id) ?? null;
  });

  /** Antetul evenimentului selectat, cu data și zilele rămase. */
  readonly eventHeader: Signal<DashboardEventView | null> = computed<DashboardEventView | null>(
    () => {
      const event: Event | null = this.selectedEvent();
      if (!event) {
        return null;
      }
      const days: number | null = event.date ? daysUntil(event.date) : null;
      return {
        id: event.id,
        name: event.name,
        dateText: event.date ? formatEventDate(event.date, event.isEstimated) : null,
        location: event.location,
        undated: event.date === null,
        past: days !== null && days < 0,
        daysLeft: days,
      };
    },
  );

  /** Sumarul invitaților pentru evenimentul selectat. */
  readonly guests: Signal<DashboardGuestsView> = computed<DashboardGuestsView>(() => {
    const guests: readonly Guest[] = this.guestsState();
    const counts = new Map<number, number>();
    for (const invitation of this.invitationsState()) {
      const id: number = invitation.statusId;
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
    return {
      invited: guests.length,
      counts,
      overdueReminders: this.invitationsState().filter((invitation: Invitation) =>
        this.isReminderDue(invitation),
      ).length,
    };
  });

  /** Sumarul bugetului pentru evenimentul selectat. */
  readonly budget: Signal<DashboardBudgetView> = computed<DashboardBudgetView>(() => {
    const totals: ExpenseTotals = this.totalsState();
    const code: string = this.currency.currency();
    return {
      ...totals,
      estimatedText: formatMoney(totals.estimated, code),
      actualText: formatMoney(totals.actual, code),
      paidText: formatMoney(totals.paid, code),
      remainingText: formatMoney(totals.remaining, code),
      nextPayments: this.nextPlannedPayments(code),
    };
  });

  /** Sumarul sarcinilor pentru evenimentul selectat. */
  readonly tasks: Signal<DashboardTasksView> = computed<DashboardTasksView>(() => {
    const summary: TaskSummary = this.tasksSummaryState();
    return {
      open: summary.open,
      overdue: summary.overdue,
      done: summary.done,
      next: summary.upcoming.slice(0, UPCOMING_LIMIT),
    };
  });

  /** Sumarul cadourilor raportat la cheltuielile evenimentului selectat. */
  readonly gifts: Signal<DashboardGiftsView> = computed<DashboardGiftsView>(() =>
    buildGiftsView(this.giftsSummaryState(), this.totalsState(), this.currency.currency()),
  );

  /** Marcajele de card gol, pentru a afișa CTA în loc de date. */
  readonly emptyCards: Signal<DashboardEmptyFlags> = computed<DashboardEmptyFlags>(() => ({
    guests: this.guestsState().length === 0,
    budget: this.totalsState().estimated === 0 && this.totalsState().actual === 0,
    tasks:
      this.tasksSummaryState().open === 0 &&
      this.tasksSummaryState().done === 0 &&
      this.tasksSummaryState().upcoming.length === 0,
  }));

  /** Statusurile de invitație încărcate, pentru etichetele din cardul de invitați. */
  readonly statuses: Signal<readonly Nomenclature[]> = this.statusesState.asReadonly();

  constructor() {
    let primed: boolean = false;
    // Prima rulare e ignorată, fiindcă `load` aduce deja nomenclatoarele.
    effect(() => {
      this.nomenclatureStore.revision();
      if (!primed) {
        primed = true;
        return;
      }
      void this.reloadStatuses();
    });
  }

  /**
   * Citește evenimentele, invitații evenimentului selectat, invitațiile
   * fiecăruia, totalurile bugetului, cadourile, plățile (pentru planificate)
   * și sumarul sarcinilor.
   */
  async load(): Promise<void> {
    const token: number = ++this.loadToken;
    this.loadingState.set(true);
    this.errorState.set(null);
    try {
      const eventId: number | null = this.eventContext.selectedId();
      const events: Event[] = await this.api.eventsList();
      if (token !== this.loadToken) {
        return;
      }
      this.eventsState.set(events);

      const [guests, expenses, totals, giftsSummary, payments, tasksSummary, statuses] =
        await Promise.all([
          this.api.guestsList({ eventId }),
          this.api.expensesList({ eventId }),
          this.api.expensesTotals({ eventId }),
          this.api.giftsSummary(eventId),
          this.api.expensePaymentsList(null),
          this.api.tasksSummary(eventId),
          this.api.nomenclatureList(DASHBOARD_KINDS.invitationStatus),
        ]);
      if (token !== this.loadToken) {
        return;
      }
      this.guestsState.set(guests);
      this.expensesState.set(expenses);
      this.totalsState.set(totals);
      this.giftsSummaryState.set(giftsSummary);
      this.tasksSummaryState.set(tasksSummary);
      this.statusesState.set(statuses);

      const invitations: Invitation[] = (
        await Promise.all(
          guests.map((guest: Guest) => this.api.invitationsListForGuest(guest.id)),
        )
      ).flat();
      if (token !== this.loadToken) {
        return;
      }
      this.invitationsState.set(invitations);
      this.paymentsState.set(this.plannedPaymentsForEvent(payments, expenses));
    } catch (cause) {
      if (token === this.loadToken) {
        this.errorState.set(appErrorMessage(cause, this.i18n.dict()));
      }
    } finally {
      if (token === this.loadToken) {
        this.loadingState.set(false);
      }
    }
  }

  /** Golește selecția evenimentului, revenind la selector. */
  clearSelection(): void {
    this.eventContext.clear();
    this.reset();
  }

  /** Următoarele trei plăți planificate, sortate după scadență. */
  private nextPlannedPayments(code: string): readonly PlannedPaymentView[] {
    return [...this.paymentsState()]
      .sort((a: ExpensePayment, b: ExpensePayment) =>
        (a.dueOn ?? '9999-12-31').localeCompare(b.dueOn ?? '9999-12-31'),
      )
      .slice(0, UPCOMING_LIMIT)
      .map(
        (payment: ExpensePayment): PlannedPaymentView => ({
          payment,
          amountText: formatMoney(payment.amount, code),
          overdue: payment.dueOn !== null && payment.dueOn < this.todayIso(),
        }),
      );
  }

  /** Păstrează plățile planificate (`paidOn` null) ale evenimentului selectat. */
  private plannedPaymentsForEvent(
    payments: readonly ExpensePayment[],
    expenses: readonly Expense[],
  ): readonly ExpensePayment[] {
    const expenseIds: ReadonlySet<number> = new Set<number>(
      expenses.map((expense: Expense) => expense.id),
    );
    return payments.filter(
      (payment: ExpensePayment) =>
        payment.paidOn === null &&
        payment.deletedAt === null &&
        expenseIds.has(payment.expenseId),
    );
  }

  /** `true` dacă invitația este scadentă la memento după data de azi. */
  private isReminderDue(invitation: Invitation): boolean {
    if (!DUE_STATUS_CODES.has(this.codeFor(invitation.statusId))) {
      return false;
    }
    const remindOn: string | null = invitation.remindOn;
    if (remindOn === null || remindOn.trim().length === 0) {
      return false;
    }
    return remindOn <= this.todayIso();
  }

  /** Codul unui status de invitație după identificator. */
  private codeFor(statusId: number): string {
    return this.statusesState().find((item: Nomenclature) => item.id === statusId)?.code ?? '';
  }

  /** Ziua de azi în format ISO `YYYY-MM-DD`. */
  private todayIso(): string {
    const now: Date = new Date();
    const month: string = String(now.getMonth() + 1).padStart(2, '0');
    const day: string = String(now.getDate()).padStart(2, '0');
    return `${now.getFullYear()}-${month}-${day}`;
  }

  /** Reîncarcă doar statusurile de invitație, după o modificare în setări. */
  private async reloadStatuses(): Promise<void> {
    try {
      const statuses: Nomenclature[] = await this.api.nomenclatureList(
        DASHBOARD_KINDS.invitationStatus,
      );
      this.statusesState.set(statuses);
    } catch (cause) {
      this.errorState.set(appErrorMessage(cause, this.i18n.dict()));
    }
  }

  /** Resetează starea agregată la valorile goale. */
  private reset(): void {
    this.eventsState.set([]);
    this.guestsState.set([]);
    this.invitationsState.set([]);
    this.totalsState.set(EMPTY_TOTALS);
    this.giftsSummaryState.set(EMPTY_GIFT_SUMMARY);
    this.expensesState.set([]);
    this.paymentsState.set([]);
    this.tasksSummaryState.set(EMPTY_TASK_SUMMARY);
  }
}

/** Agregă plicurile și cheltuielile evenimentului selectat, cu sumele formatate. */
export function buildGiftsView(
  summary: GiftSummary,
  totals: ExpenseTotals,
  code: string = DEFAULT_CURRENCY,
): DashboardGiftsView {
  const difference: number = summary.moneyTotal - totals.actual;
  return {
    moneyTotal: summary.moneyTotal,
    moneyTotalText: formatMoney(summary.moneyTotal, code),
    giftsCount: summary.giftsCount,
    actual: totals.actual,
    paid: totals.paid,
    difference,
    differenceText: formatMoney(difference, code),
    actualText: formatMoney(totals.actual, code),
    paidText: formatMoney(totals.paid, code),
    covered: difference >= 0,
    empty: summary.giftsCount === 0,
  };
}