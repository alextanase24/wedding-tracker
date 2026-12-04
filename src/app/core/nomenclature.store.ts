import { Injectable, Signal, computed, inject, signal } from '@angular/core';

import { ApiService } from './api.service';
import { appErrorMessage } from './app-error';
import { I18nService } from './i18n/i18n.service';
import { NOMENCLATURE_KINDS } from './nomenclature-kinds';
import { Nomenclature, NomenclatureMoveDirection, NomenclaturePatch } from './models';
import { ToastService } from './services/toast.service';
import { uniqueCode } from '../shared/util/slug.util';

/** Datele unei valori noi de nomenclator, fără cod (se calculează din etichetă). */
export interface NomenclatureDraft {
  /** Eticheta afișată; spațiile din capete sunt eliminate. */
  readonly label: string;
  /** Culoarea hexazecimală opțională. */
  readonly color?: string | null;
}

/** Modificările permise asupra unei valori de nomenclator. */
export interface NomenclatureChanges {
  /** Eticheta nouă; absentă lasă eticheta neschimbată. */
  readonly label?: string;
  /** Culoarea nouă; `null` o șterge, absentă o lasă neschimbată. */
  readonly color?: string | null;
}

/**
 * Starea reacțivă a listelor controlate: valorile pe tip, încărcarea lor și
 * operațiile de scriere care reîncarcă tipul atins. Fiecare mutare reușită
 * crește `revision`, iar erorile ajung mapate în `error`; mutările întorc
 * `true`/`false` ca apelantul să decidă dacă închide dialogul.
 */
@Injectable({ providedIn: 'root' })
export class NomenclatureStore {
  private readonly api: ApiService = inject(ApiService);
  private readonly i18n: I18nService = inject(I18nService);
  private readonly toast: ToastService = inject(ToastService);

  /** Semnalele `values` deja create, câte unul pe tip. */
  private readonly valuesCache = new Map<string, Signal<readonly Nomenclature[]>>();

  private readonly byKindState =
    signal<Readonly<Record<string, readonly Nomenclature[]>>>({});
  private readonly loadingState = signal<boolean>(false);
  private readonly revisionState = signal<number>(0);
  private readonly errorState = signal<string | null>(null);

  /** Valorile active ale fiecărui tip încărcat. */
  readonly byKind: Signal<Readonly<Record<string, readonly Nomenclature[]>>> =
    this.byKindState.asReadonly();
  /** `true` în timpul unei încărcări. */
  readonly loading: Signal<boolean> = this.loadingState.asReadonly();
  /** Contorul mutărilor reușite; consumatorii reîncarcă pe schimbarea lui. */
  readonly revision: Signal<number> = this.revisionState.asReadonly();
  /** Mesajul de eroare în limba activă, sau `null`. */
  readonly error: Signal<string | null> = this.errorState.asReadonly();

  /** Valorile unui tip, ca semnal stabil, refolosit între apeluri. */
  values(kind: string): Signal<readonly Nomenclature[]> {
    const cached: Signal<readonly Nomenclature[]> | undefined = this.valuesCache.get(kind);
    if (cached !== undefined) {
      return cached;
    }
    const list = computed<readonly Nomenclature[]>(() => this.byKindState()[kind] ?? []);
    this.valuesCache.set(kind, list);
    return list;
  }

  /** Încarcă valorile unui singur tip. */
  async load(kind: string): Promise<void> {
    this.loadingState.set(true);
    this.errorState.set(null);
    try {
      await this.refresh(kind);
    } catch (cause) {
      this.fail(cause);
    } finally {
      this.loadingState.set(false);
    }
  }

  /** Încarcă toate tipurile din registru, într-un singur val de cereri. */
  async loadAll(): Promise<void> {
    this.loadingState.set(true);
    this.errorState.set(null);
    try {
      const lists: Nomenclature[][] = await Promise.all(
        NOMENCLATURE_KINDS.map((entry) => this.api.nomenclatureList(entry.kind)),
      );
      const next: Record<string, readonly Nomenclature[]> = {};
      NOMENCLATURE_KINDS.forEach((entry, index: number) => {
        next[entry.kind] = lists[index];
      });
      this.byKindState.update((current) => ({ ...current, ...next }));
    } catch (cause) {
      this.fail(cause);
    } finally {
      this.loadingState.set(false);
    }
  }

  /** Creează o valoare, cu codul dedus din etichetă, apoi reîncarcă tipul. */
  async create(kind: string, input: NomenclatureDraft): Promise<boolean> {
    const label: string = input.label.trim();
    const code: string = uniqueCode(label, this.codesOf(kind));
    return this.mutate(kind, () =>
      this.api.nomenclatureCreate({
        kind,
        code,
        label,
        color: input.color ?? null,
      }),
    );
  }

  /** Modifică eticheta și/sau culoarea, apoi reîncarcă tipul. */
  async update(id: number, changes: NomenclatureChanges): Promise<boolean> {
    // Restricția pentru rândurile de sistem este impusă de backend, care întoarce `system_row`.
    const patch: NomenclaturePatch = {};
    if (changes.label !== undefined) {
      patch.label = changes.label.trim();
    }
    if (changes.color !== undefined) {
      patch.color = changes.color;
    }
    return this.mutate(this.kindOf(id), () => this.api.nomenclatureUpdate(id, patch));
  }

  /** Șterge logic o valoare; backend-ul refuză cu `in_use` dacă are referințe. */
  async remove(id: number): Promise<boolean> {
    return this.mutate(this.kindOf(id), () => this.api.nomenclatureSoftDelete(id));
  }

  /** Reasignează referințele pe altă valoare și șterge valoarea sursă. */
  async reassignAndDelete(id: number, targetId: number): Promise<boolean> {
    return this.mutate(this.kindOf(id), () =>
      this.api.nomenclatureReassignDelete(id, targetId),
    );
  }

  /** Mută valoarea cu o poziție în sus sau în jos, apoi reîncarcă tipul. */
  async move(id: number, direction: NomenclatureMoveDirection): Promise<boolean> {
    return this.mutate(this.kindOf(id), () => this.api.nomenclatureMove(id, direction));
  }

  /**
   * Aplică imediat ordinea dată, apoi o salvează; la eroare revine la ordinea
   * anterioară și afișează notificarea de eroare.
   */
  async reorderOptimistic(kind: string, orderedIds: readonly number[]): Promise<boolean> {
    this.errorState.set(null);
    const previous: readonly Nomenclature[] = this.byKindState()[kind] ?? [];
    const remaining = new Map<number, Nomenclature>(
      previous.map((row: Nomenclature) => [row.id, row]),
    );
    const next: Nomenclature[] = [];
    for (const id of orderedIds) {
      const row: Nomenclature | undefined = remaining.get(id);
      if (row) {
        next.push(row);
        remaining.delete(id);
      }
    }
    next.push(...remaining.values());
    this.byKindState.update((current) => ({ ...current, [kind]: next }));
    try {
      const saved: Nomenclature[] = await this.api.nomenclatureReorder(kind, [...orderedIds]);
      this.byKindState.update((current) => ({ ...current, [kind]: saved }));
      this.revisionState.update((current: number) => current + 1);
      return true;
    } catch {
      this.byKindState.update((current) => ({ ...current, [kind]: previous }));
      this.toast.error(this.i18n.dict().settings.nomenclature.reorderError);
      return false;
    }
  }

  /** Golește mesajul de eroare curent. */
  clearError(): void {
    this.errorState.set(null);
  }

  /** Rulează o mutare, reîncarcă tipul atins, crește `revision` și mapează erorile. */
  private async mutate(kind: string | null, action: () => Promise<unknown>): Promise<boolean> {
    this.errorState.set(null);
    try {
      await action();
      if (kind !== null) {
        await this.refresh(kind);
      }
      this.revisionState.update((current: number) => current + 1);
      return true;
    } catch (cause) {
      this.fail(cause);
      return false;
    }
  }

  /** Recitește lista unui tip, sursa de adevăr pentru ordine și număr de utilizări. */
  private async refresh(kind: string): Promise<void> {
    const rows: Nomenclature[] = await this.api.nomenclatureList(kind);
    this.byKindState.update((current) => ({ ...current, [kind]: rows }));
  }

  /** Codurile deja folosite în tipul dat. */
  private codesOf(kind: string): readonly string[] {
    return (this.byKindState()[kind] ?? []).map((row: Nomenclature) => row.code);
  }

  /** Tipul valorii cu identificatorul dat, dacă este încărcată. */
  private kindOf(id: number): string | null {
    for (const [kind, rows] of Object.entries(this.byKindState())) {
      if (rows.some((row: Nomenclature) => row.id === id)) {
        return kind;
      }
    }
    return null;
  }

  /** Salvează mesajul de eroare mapat în limba activă. */
  private fail(cause: unknown): void {
    this.errorState.set(appErrorMessage(cause, this.i18n.dict()));
  }
}
