import { Injectable, Signal, computed, inject, signal } from '@angular/core';

import { ApiService } from './api.service';
import { appErrorMessage } from './app-error';
import { CurrencyService } from './currency.service';
import { I18nService } from './i18n/i18n.service';
import { EventContextService } from './services/event-context.service';
import { ToastService } from './services/toast.service';
import {
  MenuHeadcount,
  MenuItem,
  MenuItemPatch,
  MenuSummary,
  MenuTagCount,
  NewMenuItem,
  Nomenclature,
} from './models';
import { formatMoney } from '../shared/util/money.util';
import { formatQuantity } from '../shared/util/quantity.util';

/** Tipurile de nomenclator folosite de modulul meniului. */
export const MENU_NOMENCLATURE_KINDS = {
  foodType: 'food_type',
  drinkType: 'drink_type',
  dietaryTag: 'dietary_tag',
} as const;

/** Bazele de calcul ale sumarului. */
export type MenuBasis = 'confirmed' | 'not_declined';

/** Secțiunile meniului. */
export type MenuSection = 'food' | 'drink';

/** Datele de creare a unui element, fără evenimentul care vine din context. */
export type MenuDraft = Omit<NewMenuItem, 'eventId'>;

/** Nomenclatoarele de tipuri și restricții, grupate pe listă. */
export interface MenuNomenclatures {
  /** Valorile pentru tipurile de mâncare. */
  readonly foodTypes: readonly Nomenclature[];
  /** Valorile pentru tipurile de băutură. */
  readonly drinkTypes: readonly Nomenclature[];
  /** Valorile pentru restricțiile alimentare. */
  readonly tags: readonly Nomenclature[];
}

/** Un element din meniu, cu textele calculate în moneda activă. */
export interface MenuRow {
  /** Elementul din meniu. */
  readonly item: MenuItem;
  /** Eticheta tipului, goală când tipul lipsește. */
  readonly typeLabel: string;
  /** Cantitatea pe persoană, formatată; goală când lipsește. */
  readonly qtyText: string;
  /** Prețul pe persoană, formatat; goală când lipsește. */
  readonly priceText: string;
  /** Cantitatea totală, formatată; goală când lipsește. */
  readonly totalQtyText: string;
  /** Costul total, formatat; goală când lipsește. */
  readonly totalCostText: string;
  /** Etichetele restricțiilor acoperite. */
  readonly tagLabels: readonly string[];
}

/** Un grup din vederea meniului (un tip de nomenclator). */
export interface MenuGroup {
  /** Identificatorul tipului; `null` pentru elementele fără tip cunoscut. */
  readonly typeId: number | null;
  /** Numele afișat al grupului. */
  readonly name: string;
  /** Rândurile grupului, în ordinea de afișare. */
  readonly rows: readonly MenuRow[];
}

/** Sumarul curent, cu sumele formatate în moneda activă. */
export interface MenuSummaryView {
  /** Numărul de persoane. */
  readonly headcount: MenuHeadcount;
  /** Numărul de invitați pentru fiecare restricție. */
  readonly tagCounts: readonly MenuTagCount[];
  /** Costul total, formatat. */
  readonly totalCostText: string;
  /** Costul pe persoană, formatat; `—` când nu există persoane. */
  readonly costPerPersonText: string;
  /** Eticheta restricției pentru fiecare avertisment. */
  readonly warnings: readonly MenuWarning[];
}

/** Un avertisment de acoperire, cu eticheta restricției. */
export interface MenuWarning {
  /** Identificatorul restricției. */
  readonly tagId: number;
  /** Eticheta restricției. */
  readonly tagLabel: string;
  /** Numărul de invitați fără preparat care acoperă restricția. */
  readonly guests: number;
}

/** Sumarul gol, folosit înainte de prima încărcare. */
const EMPTY_SUMMARY: MenuSummary = {
  headcount: { all: 0, adults: 0, children: 0 },
  tagGuestCounts: [],
  totalCost: 0,
  costPerPerson: null,
  coverageWarnings: [],
};

/**
 * Starea reacțivă a meniului evenimentului selectat: elemente pe secțiuni,
 * grupate pe tipuri, sumar cu bază de calcul schimbabilă, reordonare
 * optimistă cu revenire la eroare și ștergere cu restaurare.
 */
@Injectable({ providedIn: 'root' })
export class MenuStore {
  private readonly api: ApiService = inject(ApiService);
  private readonly eventContext: EventContextService = inject(EventContextService);
  private readonly currency: CurrencyService = inject(CurrencyService);
  private readonly toast: ToastService = inject(ToastService);
  private readonly i18n: I18nService = inject(I18nService);

  private readonly foodState = signal<readonly MenuItem[]>([]);
  private readonly drinkState = signal<readonly MenuItem[]>([]);
  private readonly summaryState = signal<MenuSummary>(EMPTY_SUMMARY);
  private readonly foodTypesState = signal<readonly Nomenclature[]>([]);
  private readonly drinkTypesState = signal<readonly Nomenclature[]>([]);
  private readonly tagsState = signal<readonly Nomenclature[]>([]);
  private readonly loadingState = signal<boolean>(false);
  private readonly errorState = signal<string | null>(null);

  /** Tokenul ultimei încărcări, ca un răspuns vechi să nu suprascrie rezultate noi. */
  private loadToken = 0;

  private readonly sectionState = signal<MenuSection>('food');
  private readonly basisState = signal<MenuBasis>('confirmed');

  /** Elementele secțiunii curente, în ordinea de afișare. */
  readonly items: Signal<readonly MenuItem[]> = computed<readonly MenuItem[]>(() =>
    this.sectionState() === 'food' ? this.foodState() : this.drinkState(),
  );
  /** `true` în timpul unei încărcări. */
  readonly loading: Signal<boolean> = this.loadingState.asReadonly();
  /** Mesajul de eroare în română, sau `null`. */
  readonly error: Signal<string | null> = this.errorState.asReadonly();

  /** Secțiunea curentă. */
  readonly section: Signal<MenuSection> = this.sectionState.asReadonly();
  /** Baza de calcul curentă. */
  readonly basis: Signal<MenuBasis> = this.basisState.asReadonly();

  /** Nomenclatoarele de tipuri și restricții. */
  readonly nomenclatures: Signal<MenuNomenclatures> = computed<MenuNomenclatures>(() => ({
    foodTypes: this.foodTypesState(),
    drinkTypes: this.drinkTypesState(),
    tags: this.tagsState(),
  }));

  /** Sumarul curent, cu sumele formatate în moneda activă. */
  readonly summary: Signal<MenuSummaryView> = computed<MenuSummaryView>(() => {
    const value: MenuSummary = this.summaryState();
    const code: string = this.currency.currency();
    return {
      headcount: value.headcount,
      tagCounts: value.tagGuestCounts,
      totalCostText: formatMoney(value.totalCost, code),
      costPerPersonText:
        value.costPerPerson === null ? '—' : formatMoney(value.costPerPerson, code),
      warnings: value.coverageWarnings.map(
        (warning: MenuTagCount & { tag_id?: number; tag_label?: string }) => ({
          tagId: warning.tagId ?? warning.tag_id ?? 0,
          tagLabel: warning.tagLabel ?? warning.tag_label ?? '',
          guests: warning.guests,
        }),
      ),
    };
  });

  /** Rândurile secțiunii curente, grupate pe tipuri în ordinea nomenclatorului. */
  readonly groupedView: Signal<readonly MenuGroup[]> = computed<readonly MenuGroup[]>(() =>
    this.buildGroups(this.items(), this.typesForSection()),
  );

  /** Identificatorii rândurilor secțiunii curente, în ordinea de afișare. */
  readonly itemIds: Signal<readonly number[]> = computed<readonly number[]>(() =>
    this.items().map((item: MenuItem) => item.id),
  );

  /** Schimbă secțiunea și reîncarcă. */
  setSection(value: MenuSection): Promise<void> {
    this.sectionState.set(value);
    return this.load();
  }

  /** Schimbă baza de calcul și reîncarcă sumarul. */
  setBasis(value: MenuBasis): Promise<void> {
    this.basisState.set(value);
    return this.load();
  }

  /** Încarcă elementele ambelor secțiuni, sumarul și nomenclatoarele. */
  async load(): Promise<void> {
    const token: number = ++this.loadToken;
    const eventId: number | null = this.eventContext.selectedId();
    if (eventId === null) {
      this.foodState.set([]);
      this.drinkState.set([]);
      this.summaryState.set(EMPTY_SUMMARY);
      this.loadingState.set(false);
      return;
    }
    this.loadingState.set(true);
    this.errorState.set(null);
    try {
      const [food, drink, summary, foodTypes, drinkTypes, tags] = await Promise.all([
        this.api.menuList(eventId, 'food'),
        this.api.menuList(eventId, 'drink'),
        this.api.menuSummary(eventId, this.basisState()),
        this.api.nomenclatureList(MENU_NOMENCLATURE_KINDS.foodType),
        this.api.nomenclatureList(MENU_NOMENCLATURE_KINDS.drinkType),
        this.api.nomenclatureList(MENU_NOMENCLATURE_KINDS.dietaryTag),
      ]);
      if (token !== this.loadToken) {
        return;
      }
      // Listarea folosește baza „confirmat”; la altă bază recalculăm câmpurile
      // calculate din prețurile elementelor și numărul de persoane al sumarului.
      this.foodState.set(this.applyBasis(food, summary));
      this.drinkState.set(this.applyBasis(drink, summary));
      this.summaryState.set(summary);
      this.foodTypesState.set(foodTypes);
      this.drinkTypesState.set(drinkTypes);
      this.tagsState.set(tags);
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

  /** Creează un element în secțiunea curentă și reîncarcă. */
  async createItem(input: MenuDraft): Promise<void> {
    await this.mutate(() =>
      this.api.menuCreate({ ...input, eventId: this.requireEventId() }),
    );
  }

  /** Modifică parțial un element și reîncarcă. */
  async updateItem(id: number, patch: MenuItemPatch): Promise<void> {
    await this.mutate(() => this.api.menuUpdate(id, patch));
  }

  /** Înlocuiește restricțiile acoperite de un element și reîncarcă. */
  async setItemTags(id: number, tagIds: readonly number[]): Promise<void> {
    await this.mutate(() => this.api.menuSetTags(id, [...tagIds]));
  }

  /**
   * Șterge logic un element și oferă restaurarea. Erorile se propagă către
   * pagină, care afișează o singură notificare.
   */
  async remove(id: number): Promise<void> {
    await this.api.menuDelete(id);
    await this.load();
    this.toast.undo(this.i18n.dict().menu.deletedToast, () => {
      void this.restore(id).catch((cause: unknown) =>
        this.toast.error(appErrorMessage(cause, this.i18n.dict())),
      );
    });
  }

  /** Restaurează un element șters și reîncarcă. */
  async restore(id: number): Promise<void> {
    try {
      await this.api.menuRestore(id);
      await this.load();
    } catch (cause) {
      this.toast.error(appErrorMessage(cause, this.i18n.dict()));
    }
  }

  /** Mută elementul cu o poziție mai sus; ignorat la începutul listei. */
  moveUp(id: number): Promise<void> {
    return this.move(id, -1);
  }

  /** Mută elementul cu o poziție mai jos; ignorat la finalul listei. */
  moveDown(id: number): Promise<void> {
    return this.move(id, 1);
  }

  /**
   * Aplică imediat ordinea dată, apoi o salvează; la eroare revine la ordinea
   * anterioară și afișează notificarea de eroare.
   */
  async reorderOptimistic(orderedIds: readonly number[]): Promise<void> {
    const eventId: number | null = this.eventContext.selectedId();
    if (eventId === null) {
      return;
    }
    const section: MenuSection = this.sectionState();
    const previous: readonly MenuItem[] = this.items();
    const remaining = new Map<number, MenuItem>(
      previous.map((item: MenuItem) => [item.id, item]),
    );
    const next: MenuItem[] = [];
    for (const id of orderedIds) {
      const item: MenuItem | undefined = remaining.get(id);
      if (item) {
        next.push(item);
        remaining.delete(id);
      }
    }
    next.push(...remaining.values());
    this.setSectionItems(section, next);
    try {
      const saved: MenuItem[] = await this.api.menuReorder(eventId, section, [...orderedIds]);
      this.setSectionItems(section, saved);
    } catch (cause) {
      this.setSectionItems(section, previous);
      this.toast.error(appErrorMessage(cause, this.i18n.dict()));
    }
  }

  /** Identificatorul evenimentului selectat, cu eroare când lipsește. */
  private requireEventId(): number {
    const eventId: number | null = this.eventContext.selectedId();
    if (eventId === null) {
      throw new Error('Selectați un eveniment.');
    }
    return eventId;
  }

  /** Tipurile nomenclatorului pentru secțiunea curentă. */
  private typesForSection(): readonly Nomenclature[] {
    return this.sectionState() === 'food'
      ? this.foodTypesState()
      : this.drinkTypesState();
  }

  /**
   * Recalculează câmpurile calculate ale elementelor pentru baza aleasă,
   * păstrând tipurile și cantitățile din listare.
   */
  private applyBasis(
    items: readonly MenuItem[],
    summary: MenuSummary,
  ): readonly MenuItem[] {
    if (this.basisState() === 'confirmed') {
      return items;
    }
    const headcount = summary.headcount;
    return items.map((item: MenuItem) => {
      const persons: number =
        item.appliesTo === 'adults'
          ? headcount.adults
          : item.appliesTo === 'children'
            ? headcount.children
            : headcount.all;
      return {
        ...item,
        totalQuantityX100:
          item.qtyPerPersonX100 === null ? null : item.qtyPerPersonX100 * persons,
        totalCost: item.pricePerPerson === null ? null : item.pricePerPerson * persons,
      };
    });
  }

  /** Înlocuiește elementele secțiunii date. */
  private setSectionItems(section: MenuSection, items: readonly MenuItem[]): void {
    if (section === 'food') {
      this.foodState.set(items);
    } else {
      this.drinkState.set(items);
    }
  }

  /** Mută elementul cu o poziție, fără efect la capetele listei. */
  private async move(id: number, delta: number): Promise<void> {
    const items: MenuItem[] = [...this.items()];
    const index: number = items.findIndex((item: MenuItem) => item.id === id);
    const target: number = index + delta;
    if (index < 0 || target < 0 || target >= items.length) {
      return;
    }
    const [moved] = items.splice(index, 1);
    items.splice(target, 0, moved);
    await this.reorderOptimistic(items.map((item: MenuItem) => item.id));
  }

  /** Rulează o operație de scriere, reîncarcă la succes și propagă erorile. */
  private async mutate(action: () => Promise<unknown>): Promise<void> {
    await action();
    await this.load();
  }

  /** Grupează elementele pe tipuri, în ordinea nomenclatorului. */
  private buildGroups(
    items: readonly MenuItem[],
    types: readonly Nomenclature[],
  ): readonly MenuGroup[] {
    const groups: MenuGroup[] = [];
    const claimed = new Set<number>();
    for (const type of types) {
      const rows: readonly MenuItem[] = items.filter(
        (item: MenuItem) => item.typeId === type.id,
      );
      if (rows.length === 0) {
        continue;
      }
      for (const row of rows) {
        claimed.add(row.id);
      }
      groups.push({
        typeId: type.id,
        name: type.label,
        rows: rows.map((item: MenuItem) => this.toRow(item, types)),
      });
    }
    const rest: readonly MenuItem[] = items.filter((item: MenuItem) => !claimed.has(item.id));
    if (rest.length > 0) {
      groups.push({
        typeId: null,
        name: '',
        rows: rest.map((item: MenuItem) => this.toRow(item, types)),
      });
    }
    return groups;
  }

  /** Transformă un element într-un rând cu textele calculate. */
  private toRow(item: MenuItem, types: readonly Nomenclature[]): MenuRow {
    const code: string = this.currency.currency();
    const tags = this.tagsState();
    return {
      item,
      typeLabel: types.find((type: Nomenclature) => type.id === item.typeId)?.label ?? '',
      qtyText: item.qtyPerPersonX100 === null ? '' : formatQuantity(item.qtyPerPersonX100),
      priceText: item.pricePerPerson === null ? '' : formatMoney(item.pricePerPerson, code),
      totalQtyText:
        item.totalQuantityX100 === null ? '' : formatQuantity(item.totalQuantityX100),
      totalCostText: item.totalCost === null ? '' : formatMoney(item.totalCost, code),
      tagLabels: item.tagIds
        .map((id: number) => tags.find((tag: Nomenclature) => tag.id === id)?.label)
        .filter((label: string | undefined): label is string => label !== undefined),
    };
  }
}