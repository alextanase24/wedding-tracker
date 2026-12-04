import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DragDropModule } from '@angular/cdk/drag-drop';
import { Select } from 'primeng/select';
import { Skeleton } from 'primeng/skeleton';
import { TooltipModule } from 'primeng/tooltip';
import { PaginatorModule } from 'primeng/paginator';
import { PaginatorState } from 'primeng/types/paginator';
import { TableModule } from 'primeng/table';

import { Dict, resolveDictKey } from '../../core/i18n/dict';
import { I18nService } from '../../core/i18n/i18n.service';
import { Nomenclature } from '../../core/models';
import { NOMENCLATURE_KINDS } from '../../core/nomenclature-kinds';
import { NomenclatureStore } from '../../core/nomenclature.store';
import { ConfirmService } from '../../core/services/confirm.service';
import { ToastService } from '../../core/services/toast.service';
import { DialogService } from '../../shared/dialog/dialog.service';
import { Breadcrumb } from '../../shared/ui/breadcrumb/breadcrumb';
import { DragReorder, DragReorderEvent } from '../../shared/ui/drag-reorder/drag-reorder';
import { Field } from '../../shared/ui/field/field';
import { clampPageFirst, pageSizeOptions, pageSizeSelectOptions, PageSizeSelectOption, rangeText, slicePage } from '../../shared/ui/page-slice';
import {
  NomenclatureDeleteDialog,
  NomenclatureDeleteDialogData,
} from './nomenclature-delete-dialog/nomenclature-delete-dialog';
import { NomenclatureDialog } from './nomenclature-dialog/nomenclature-dialog';

/** O listă controlată din meniul stâng. */
interface KindEntry {
  readonly kind: string;
  readonly icon: string;
  readonly label: string;
}

/** Opțiunea selectorului de tip, pentru ecranele înguste. */
interface KindOption {
  readonly label: string;
  readonly value: string;
}

/** Pagina de nomenclatoare: listă de tipuri + valorile tipului activ. */
@Component({
  selector: 'app-settings-nomenclatures',
  imports: [
    Breadcrumb,
    DragDropModule,
    DragReorder,
    Field,
    FormsModule,
    PaginatorModule,
    Select,
    Skeleton,
    TableModule,
    TooltipModule,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './settings-nomenclatures.html',
  styleUrl: './settings-nomenclatures.css',
  host: { '(document:keydown)': 'onKeydown($event)' },
})
export class SettingsNomenclatures {
  private readonly i18n: I18nService = inject(I18nService);
  private readonly dialogs: DialogService = inject(DialogService);
  private readonly confirm: ConfirmService = inject(ConfirmService);
  private readonly toast: ToastService = inject(ToastService);

  protected readonly store: NomenclatureStore = inject(NomenclatureStore);

  protected get ro(): Dict {
    return this.i18n.dict();
  }

  /** Tipul activ; prima listă din registru e selectată la intrare. */
  protected readonly activeKind = signal<string>(NOMENCLATURE_KINDS[0].kind);

  constructor() {
    // Valorile se încarcă la intrare și la fiecare schimbare de tip.
    effect(() => {
      void this.store.load(this.activeKind());
    });
  }

  /** Tipurile din registru, cu etichete în limba activă. */
  protected readonly kinds = computed<readonly KindEntry[]>(() => {
    const dict: Dict = this.ro;
    return NOMENCLATURE_KINDS.map((entry) => ({
      kind: entry.kind,
      icon: entry.icon,
      label: resolveDictKey(dict, entry.labelKey),
    }));
  });

  /** Opțiunile selectorului pentru ecrane înguste. */
  protected readonly kindOptions = computed<readonly KindOption[]>(() =>
    this.kinds().map((kind: KindEntry) => ({ label: kind.label, value: kind.kind })),
  );

  /** Eticheta tipului activ, pentru titlu și textele golului. */
  protected readonly activeLabel = computed<string>(
    () => this.kinds().find((kind: KindEntry) => kind.kind === this.activeKind())?.label ?? '',
  );

  /** Valorile tipului activ. */
  protected readonly values = computed<readonly Nomenclature[]>(
    () => this.store.values(this.activeKind())(),
  );

  protected readonly hasRows = computed<boolean>(() => this.values().length > 0);
  protected readonly hasSystem = computed<boolean>(() =>
    this.values().some((row: Nomenclature) => row.isSystem),
  );

  /** Identificatorii valorilor, în ordinea de afișare. */
  protected readonly valueIds = computed<readonly number[]>(() =>
    this.values().map((row: Nomenclature) => row.id),
  );

  /** Totalul de valori (pentru paginator). */
  protected readonly totalRows = computed<number>(() => this.values().length);

  /** Mărimea paginii curente pentru tabel. */
  protected readonly pageSize = signal<number>(10);

  /** Opțiunile de mărime a paginii, cu „toate” tradus. */
  protected readonly pageSizeOptions = computed(() => pageSizeOptions(this.ro.common.all));

  /** Indexul primei înregistrări pe pagina curentă. */
  protected readonly pageFirst = signal<number>(0);

  /** Prima înregistrare afișată, frânată la totalul existent. */
  protected readonly paginatorFirst = computed<number>(() =>
    clampPageFirst(this.pageFirst(), this.totalRows(), this.pageSize()),
  );

  /** Opțiunile de mărime a paginii pentru `p-select`. */
  protected readonly pageSizeSelectOptions = computed<readonly PageSizeSelectOption[]>(() =>
    pageSizeSelectOptions(this.pageSizeOptions(), this.totalRows()),
  );

  /** Textul „afișate X–Y din TOTAL” pentru footer. */
  protected readonly rangeText = computed<string>(() =>
    rangeText(this.ro.shared.range, this.paginatorFirst(), this.pageSize(), this.totalRows()),
  );

  /** Valorile paginii curente, tăiate din lista completă. */
  protected readonly pageRows = computed<readonly Nomenclature[]>(() =>
    slicePage(this.values(), this.paginatorFirst(), this.pageSize()),
  );

  /** Identificatorii paginii curente, baza reordonării pe pagină. */
  protected readonly pageIds = computed<readonly number[]>(() =>
    this.pageRows().map((row: Nomenclature) => row.id),
  );

  /** Schimbă tipul activ și revine la prima pagină. */
  protected selectKind(kind: string): void {
    this.pageFirst.set(0);
    this.activeKind.set(kind);
  }

  /** Textul de utilizare, cu numărul de referințe. */
  protected usedBy(count: number): string {
    return this.ro.settings.nomenclature.usedBy.replace('{n}', String(count));
  }

  /** Textul stării goale, cu numele listei active. */
  protected emptyText(): string {
    return this.ro.settings.nomenclature.emptyText.replace('{kind}', this.activeLabel());
  }

  /** Deschide foaia de creare a unei valori pe tipul activ. */
  protected openCreate(): void {
    const dict = this.ro.settings.nomenclature;
    void this.dialogs.open<boolean, NomenclatureDialogDataLike>(NomenclatureDialog, {
      heading: dict.createHeading.replace('{kind}', this.activeLabel()),
      data: { kind: this.activeKind(), value: null },
    });
  }

  /** Deschide foaia de editare pentru valoarea dată. */
  protected openEdit(row: Nomenclature): void {
    void this.dialogs.open<boolean, NomenclatureDialogDataLike>(NomenclatureDialog, {
      heading: this.ro.settings.nomenclature.editHeading,
      data: { kind: this.activeKind(), value: row },
    });
  }

  /** Șterge cu confirmare sau, la utilizare, cu mutarea referințelor pe altă valoare. */
  protected async onDelete(row: Nomenclature): Promise<void> {
    const dict = this.ro.settings.nomenclature;
    if (row.usageCount === 0) {
      const accepted: boolean = await this.confirm.confirm({
        message: dict.deleteMessage.replace('{label}', row.label),
        okLabel: dict.deleteOk,
        danger: true,
      });
      if (accepted && (await this.store.remove(row.id))) {
        this.toast.success(dict.deletedToast);
      }
      return;
    }
    const others: readonly Nomenclature[] = this.values().filter(
      (other: Nomenclature) => other.id !== row.id,
    );
    const reassigned: boolean | null = await this.dialogs.open<
      boolean,
      NomenclatureDeleteDialogData
    >(NomenclatureDeleteDialog, {
      heading: dict.deleteHeading,
      form: false,
      data: { row, others },
    });
    if (reassigned === true) {
      this.toast.success(dict.deletedToast);
    }
  }

  /** Reordonează valorile prin glisare sau Alt+Săgeată, cu salvare optimistă. */
  protected onItemMoved(event: DragReorderEvent): void {
    // Ordonarea completă a tipului: noua ordine a paginii înlocuiește felia curente.
    const full: number[] = [...this.valueIds()];
    const start: number = this.paginatorFirst();
    const ordered: number[] = [
      ...full.slice(0, start),
      ...event.orderedIds,
      ...full.slice(start + event.orderedIds.length),
    ];
    void this.store.reorderOptimistic(this.activeKind(), ordered);
  }

  /** Actualizează pagina și mărimea paginii din paginator. */
  protected onPage(event: PaginatorState): void {
    this.pageFirst.set(event.first ?? 0);
    this.pageSize.set(event.rows ?? this.pageSize());
  }

  /** Schimbă mărimea paginii din controlul de sus și revine la prima pagină. */
  protected onPageSizeChange(value: number): void {
    this.pageSize.set(value);
    this.pageFirst.set(0);
  }

  /** Ctrl/Cmd+N deschide crearea, doar când pagina e activă și fără dialog/câmp focusat. */
  protected onKeydown(event: KeyboardEvent): void {
    if (event.defaultPrevented || event.altKey || event.shiftKey) {
      return;
    }
    if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'n') {
      return;
    }
    const target: EventTarget | null = event.target;
    if (
      target instanceof HTMLElement &&
      (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable)
    ) {
      return;
    }
    if (document.querySelector('.p-dialog')) {
      return;
    }
    event.preventDefault();
    this.openCreate();
  }
}

/** Forma datelor trimise foii de valoare; tipul complet stă în componenta foii. */
interface NomenclatureDialogDataLike {
  readonly kind: string;
  readonly value: Nomenclature | null;
}
