import { ChangeDetectionStrategy, Component, computed, inject, Signal } from '@angular/core';
import { Tag } from 'primeng/tag';
import { TooltipModule } from 'primeng/tooltip';

import { CurrencyService } from '../../../core/currency.service';
import { resolveDictKey } from '../../../core/i18n/dict';
import { Dict } from '../../../core/i18n/dict';
import { I18nService } from '../../../core/i18n/i18n.service';
import { Expense, Nomenclature, Vendor } from '../../../core/models';
import { NomenclatureStore } from '../../../core/nomenclature.store';
import { EventContextService } from '../../../core/services/event-context.service';
import { VendorsStore } from '../../../core/vendors.store';
import { DialogService } from '../../../shared/dialog/dialog.service';
import { injectDialogData } from '../../../shared/dialog/dialog-ref';
import { formatMoney } from '../../../shared/util/money.util';
import { ExpenseDialog, ExpenseFormValue } from '../../budget/expense-dialog/expense-dialog';
import { PaymentsDialog } from '../../budget/payments-dialog/payments-dialog';

/** Datele foii de detaliu furnizor: furnizorul vizat. */
export interface VendorDetailData {
  /** Furnizorul afișat. */
  readonly vendor: Vendor;
}

/** Un rând de cheltuială din foaia de detaliu, cu sumele formatate. */
interface DetailRow {
  /** Cheltuiala. */
  readonly expense: Expense;
  /** Eticheta categoriei. */
  readonly categoryText: string;
  /** Eticheta evenimentului. */
  readonly eventText: string;
  /** Suma reală, formatată. */
  readonly actualText: string;
  /** Suma plătită, formatată. */
  readonly paidText: string;
  /** Suma rămasă, formatată. */
  readonly remainingText: string;
  /** Textul stării plății. */
  readonly statusText: string;
}

/** Conținutul foii de detaliu furnizor: date de contact, note și cheltuielile legate. */
@Component({
  selector: 'app-vendor-detail',
  imports: [Tag, TooltipModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './vendor-detail.html',
  styleUrl: './vendor-detail.css',
})
export class VendorDetail {
  private readonly i18n: I18nService = inject(I18nService);
  protected readonly store: VendorsStore = inject(VendorsStore);
  private readonly currency: CurrencyService = inject(CurrencyService);
  private readonly nomenclature: NomenclatureStore = inject(NomenclatureStore);
  private readonly eventContext: EventContextService = inject(EventContextService);
  private readonly dialogs: DialogService = inject(DialogService);
  private readonly data: VendorDetailData = injectDialogData<VendorDetailData>() ?? {
    vendor: {
      id: 0,
      name: '',
      vendorTypeId: null,
      phone: null,
      email: null,
      notes: null,
      deletedAt: null,
      createdAt: '',
      updatedAt: '',
    },
  };

  protected get ro(): Dict {
    return this.i18n.dict();
  }

  /** Furnizorul afișat. */
  protected readonly vendor: Vendor = this.data.vendor;

  /** Cheltuielile furnizorului, formatate pentru afișare. */
  protected readonly rows: Signal<readonly DetailRow[]> = computed<readonly DetailRow[]>(() => {
    const code: string = this.currency.currency();
    const categories: readonly Nomenclature[] = this.nomenclature.values('expense_category')();
    const events = this.eventContext.events();
    return this.store.detailExpenses().map((expense: Expense) => ({
      expense,
      categoryText: this.labelFor(categories, expense.categoryId) || this.ro.budget.noCategory,
      eventText:
        expense.eventId === null
          ? this.ro.budget.generalGroup
          : (events.find((event) => event.id === expense.eventId)?.name ?? ''),
      actualText:
        expense.actualAmount === null ? '—' : formatMoney(expense.actualAmount, code),
      paidText: formatMoney(expense.paidTotal, code),
      remainingText: formatMoney(expense.remaining, code),
      statusText: resolveDictKey(this.ro, `budget.status.${expense.paymentStatus}`),
    }));
  });

  /** Totalurile cheltuielilor furnizorului, formatate. */
  protected readonly totalsView = computed(() => {
    const totals = this.store.detailTotals();
    const code: string = this.currency.currency();
    return {
      estimatedText: formatMoney(totals.estimated, code),
      actualText: formatMoney(totals.actual, code),
      paidText: formatMoney(totals.paid, code),
      remainingText: formatMoney(totals.remaining, code),
    };
  });

  /** Eticheta tipului furnizorului. */
  protected readonly typeLabel: string = this.store.typeLabel(this.vendor.vendorTypeId);

  constructor() {
    void this.store.loadDetail(this.vendor.id);
    void this.nomenclature.load('expense_category');
  }

  /** Deschide foaia de cheltuială nouă cu furnizorul preselectat și reîncarcă detaliul. */
  protected async addExpense(): Promise<void> {
    const result: ExpenseFormValue | null = await this.dialogs.open<ExpenseFormValue>(ExpenseDialog, {
      heading: this.ro.vendors.addExpense,
      data: {
        expense: null,
        defaultEventId: this.eventContext.selectedId(),
        defaultVendorId: this.vendor.id,
      },
    });
    if (result !== null) {
      await this.store.loadDetail(this.vendor.id);
    }
  }

  /** Deschide foaia de plăți a cheltuieli și reîncarcă detaliul la închidere. */
  protected async openPayments(expense: Expense): Promise<void> {
    await this.dialogs.open<void>(PaymentsDialog, {
      heading: this.ro.budget.paymentsTitle,
      form: false,
      data: { expenseId: expense.id },
    });
    await this.store.loadDetail(this.vendor.id);
  }

  /** Eticheta unui nomenclator după identificator. */
  private labelFor(list: readonly Nomenclature[], id: number | null): string {
    if (id === null) {
      return '';
    }
    return list.find((item: Nomenclature) => item.id === id)?.label ?? '';
  }
}