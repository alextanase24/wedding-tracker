import { Injectable, Signal, computed, inject, signal } from '@angular/core';

import { ApiService } from './api.service';
import { appErrorMessage } from './app-error';
import { CurrencyService } from './currency.service';
import { I18nService } from './i18n/i18n.service';
import { EventContextService } from './services/event-context.service';
import { ToastService } from './services/toast.service';
import {
  Event,
  Gift,
  GiftFilter,
  GiftPatch,
  GiftSummary,
  NewGift,
  Nomenclature,
} from './models';
import { formatDate } from '../shared/util/date.util';
import { formatMoney } from '../shared/util/money.util';

/** Tipul de nomenclator folosit de modulul cadourilor. */
export const GIFT_NOMENCLATURE_KINDS = {
  type: 'gift_type',
} as const;

/** Codul tipului monetar, pentru care suma devine obligatorie. */
export const MONETARY_GIFT_TYPE_CODE = 'cash';

/** Un rând din vederea cadourilor, cu sumele și datele formatate. */
export interface GiftRow {
  /** Cadoul. */
  readonly gift: Gift;
  /** Suma, formatată; `—` când lipsește. */
  readonly amountText: string;
  /** Data primirii, formatată; `—` când lipsește. */
  readonly receivedText: string;
}

/** Un grup din vederea cadourilor (un eveniment sau grupul fără eveniment). */
export interface GiftGroup {
  /** Identificatorul evenimentului; `null` pentru cadourile generale. */
  readonly eventId: number | null;
  /** Numele afișat al grupului. */
  readonly name: string;
  /** Rândurile grupului, în ordinea cerută de sortare. */
  readonly rows: readonly GiftRow[];
}

/** Totalurile curente, cu suma formatată în moneda activă. */
export interface GiftTotalsView {
  /** Suma cadourilor monetare, în subunități. */
  readonly moneyTotal: number;
  /** Suma cadourilor monetare, formatată. */
  readonly moneyTotalText: string;
  /** Numărul cadourilor. */
  readonly giftsCount: number;
}

/** Totalurile goale, folosite înainte de prima încărcare. */
const EMPTY_SUMMARY: GiftSummary = {
  moneyTotal: 0,
  giftsCount: 0,
};

/**
 * Starea reacțivă a cadourilor: listă filtrată după evenimentul selectat
 * (plus generale), grupată pe evenimente, cu totaluri și operații de scriere
 * care reîncarcă datele. Erorile de încărcare ajung în `error`, iar cele de
 * scriere se propagă către pagină.
 */
@Injectable({ providedIn: 'root' })
export class GiftsStore {
  private readonly api: ApiService = inject(ApiService);
  private readonly eventContext: EventContextService = inject(EventContextService);
  private readonly currency: CurrencyService = inject(CurrencyService);
  private readonly toast: ToastService = inject(ToastService);
  private readonly i18n: I18nService = inject(I18nService);

  private readonly giftsState = signal<readonly Gift[]>([]);
  private readonly summaryState = signal<GiftSummary>(EMPTY_SUMMARY);
  private readonly eventsState = signal<readonly Event[]>([]);
  private readonly typesState = signal<readonly Nomenclature[]>([]);
  private readonly loadingState = signal<boolean>(false);
  private readonly errorState = signal<string | null>(null);

  /** Tokenul ultimei încărcări, ca un răspuns vechi să nu suprascrie rezultate noi. */
  private loadToken = 0;

  private readonly searchState = signal<string>('');
  private readonly typeFilterState = signal<number | null>(null);
  private readonly sortState = signal<string>('received');

  /** Cadourile vizibile, așa cum au fost încărcate. */
  readonly gifts: Signal<readonly Gift[]> = this.giftsState.asReadonly();
  /** Totalurile setului vizibil. */
  readonly summary: Signal<GiftSummary> = this.summaryState.asReadonly();
  /** Evenimentele cunoscute, pentru eticheta grupului General. */
  readonly events: Signal<readonly Event[]> = this.eventsState.asReadonly();
  /** Tipurile de cadou (nomenclatorul `gift_type`). */
  readonly types: Signal<readonly Nomenclature[]> = this.typesState.asReadonly();
  /** `true` în timpul unei încărcări. */
  readonly loading: Signal<boolean> = this.loadingState.asReadonly();
  /** Mesajul de eroare în română, sau `null`. */
  readonly error: Signal<string | null> = this.errorState.asReadonly();

  /** Textul căutat curent. */
  readonly search: Signal<string> = this.searchState.asReadonly();
  /** Filtrul de tip curent. */
  readonly typeFilter: Signal<number | null> = this.typeFilterState.asReadonly();
  /** Criteriul de sortare curent. */
  readonly sort: Signal<string> = this.sortState.asReadonly();

  /** Vederea grupată pe evenimente, cu grupul fără eveniment la final. */
  readonly groupedView: Signal<readonly GiftGroup[]> = computed<readonly GiftGroup[]>(() =>
    this.buildGroups(this.giftsState(), this.eventsState(), this.currency.currency()),
  );

  /** Totalurile setului vizibil, cu suma formatată în moneda activă. */
  readonly totalsView: Signal<GiftTotalsView> = computed<GiftTotalsView>(() => {
    const summary: GiftSummary = this.summaryState();
    const code: string = this.currency.currency();
    return {
      ...summary,
      moneyTotalText: formatMoney(summary.moneyTotal, code),
    };
  });

  /** Schimbă textul căutat și reîncarcă. */
  setSearch(value: string): Promise<void> {
    this.searchState.set(value);
    return this.load();
  }

  /** Schimbă filtrul de tip și reîncarcă. */
  setTypeFilter(value: number | null): Promise<void> {
    this.typeFilterState.set(value);
    return this.load();
  }

  /** Schimbă criteriul de sortare și reîncarcă. */
  setSort(value: string): Promise<void> {
    this.sortState.set(value);
    return this.load();
  }

  /**
   * Citește cadourile (filtrate după evenimentul selectat și filtrele curente),
   * totalurile, evenimentele și tipurile de cadou.
   */
  async load(): Promise<void> {
    const token: number = ++this.loadToken;
    this.loadingState.set(true);
    this.errorState.set(null);
    try {
      const filter: GiftFilter = this.currentFilter();
      const [gifts, summary, events, types] = await Promise.all([
        this.api.giftsList(filter),
        this.api.giftsSummary(this.eventContext.selectedId()),
        this.api.eventsList(),
        this.api.nomenclatureList(GIFT_NOMENCLATURE_KINDS.type),
      ]);
      if (token !== this.loadToken) {
        return;
      }
      this.giftsState.set(gifts);
      this.summaryState.set(summary);
      this.eventsState.set(events);
      this.typesState.set(types);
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

  /** Creează un cadou și reîncarcă. */
  async createGift(input: NewGift): Promise<void> {
    await this.mutate(() => this.api.giftsCreate(input));
  }

  /** Modifică parțial un cadou și reîncarcă. */
  async updateGift(id: number, patch: GiftPatch): Promise<void> {
    await this.mutate(() => this.api.giftsUpdate(id, patch));
  }

  /**
   * Șterge logic cadourile și afișează o notificare cu acțiune de anulare
   * care le restaurează. Erorile se propagă către pagină.
   */
  async softDelete(ids: readonly number[]): Promise<void> {
    if (ids.length === 0) {
      return;
    }
    if (ids.length === 1) {
      await this.api.giftsSoftDelete(ids[0]);
    } else {
      await this.api.giftsBulkSoftDelete([...ids]);
    }
    await this.load();
    const targets: readonly number[] = [...ids];
    this.toast.undo(RO_DELETE, () => {
      void this.restore(targets).catch((cause: unknown) =>
        this.toast.error(appErrorMessage(cause, this.i18n.dict())),
      );
    });
  }

  /** Restaurează cadourile șterse și reîncarcă. */
  async restore(ids: readonly number[]): Promise<void> {
    await this.mutate(async () => {
      for (const id of ids) {
        await this.api.giftsRestore(id);
      }
    });
  }

  /** Filtrul cererii curente, inclusiv evenimentul selectat. */
  private currentFilter(): GiftFilter {
    return {
      eventId: this.eventContext.selectedId(),
      search: this.searchState().trim() || null,
      giftTypeId: this.typeFilterState(),
      sort: this.sortState(),
    };
  }

  /** Rulează o operație de scriere, reîncarcă la succes și propagă erorile. */
  private async mutate(action: () => Promise<unknown>): Promise<void> {
    await action();
    await this.load();
  }

  /** Grupează cadourile pe evenimente, cu grupul fără eveniment la final. */
  private buildGroups(
    gifts: readonly Gift[],
    events: readonly Event[],
    code: string,
  ): readonly GiftGroup[] {
    const groups: GiftGroup[] = [];
    const sorted: readonly Event[] = [...events].sort((a: Event, b: Event) =>
      a.name.localeCompare(b.name, 'ro', { sensitivity: 'base' }),
    );
    for (const event of sorted) {
      const rows: readonly Gift[] = gifts.filter((gift: Gift) => gift.eventId === event.id);
      if (rows.length === 0) {
        continue;
      }
      groups.push({
        eventId: event.id,
        name: event.name,
        rows: rows.map((gift: Gift) => this.toRow(gift, code)),
      });
    }
    const general: readonly Gift[] = gifts.filter((gift: Gift) => gift.eventId === null);
    if (general.length > 0) {
      groups.push({
        eventId: null,
        name: this.i18n.dict().gifts.generalGroup,
        rows: general.map((gift: Gift) => this.toRow(gift, code)),
      });
    }
    return groups;
  }

  /** Transformă un cadou într-un rând cu sumele și data formatate. */
  private toRow(gift: Gift, code: string): GiftRow {
    return {
      gift,
      amountText: gift.amount === null ? '—' : formatMoney(gift.amount, code),
      receivedText: gift.receivedOn === null ? '—' : formatDate(gift.receivedOn),
    };
  }
}

/** Textul notificării de ștergere cu acțiune de anulare. */
const RO_DELETE = 'Cadoul a fost șters.';