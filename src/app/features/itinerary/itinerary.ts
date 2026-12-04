import { FormsModule } from '@angular/forms';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  model,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { PrimeNG } from 'primeng/config';
import { MenuItem } from 'primeng/api';
import { DatePicker } from 'primeng/datepicker';
import { Menu } from 'primeng/menu';
import { Skeleton } from 'primeng/skeleton';

import { appErrorMessage } from '../../core/app-error';
import { Dict } from '../../core/i18n/dict';
import { I18nService } from '../../core/i18n/i18n.service';
import { flagOutOfOrder, ItineraryStore } from '../../core/itinerary.store';
import { Event, ItineraryItem } from '../../core/models';
import { EventContextService } from '../../core/services/event-context.service';
import { ShortcutService } from '../../core/services/shortcut.service';
import { ToastService } from '../../core/services/toast.service';
import { DialogService } from '../../shared/dialog/dialog.service';
import { DragReorderEvent } from '../../shared/ui/drag-reorder/drag-reorder';
import { EventSelect } from '../../shared/ui/event-select/event-select';
import {
  formatDateLong,
  formatEventDate,
  parseIsoDate,
  toIsoDate,
} from '../../shared/util/date.util';
import {
  ItineraryDialog,
  ItineraryDialogData,
  ItineraryFormValue,
} from './itinerary-dialog/itinerary-dialog';
import {
  ItineraryTimeline,
  RowMenuRequest,
} from './itinerary-timeline/itinerary-timeline';

/** Numele românești ale calendarului PrimeNG, sincron cu limba activă. */
const RO_CALENDAR = {
  dayNames: ['Duminică', 'Luni', 'Marți', 'Miercuri', 'Joi', 'Vineri', 'Sâmbătă'],
  dayNamesShort: ['Dum', 'Lun', 'Mar', 'Mie', 'Joi', 'Vin', 'Sâm'],
  dayNamesMin: ['Du', 'Lu', 'Ma', 'Mi', 'Jo', 'Vi', 'Sâ'],
  monthNames: [
    'ianuarie',
    'februarie',
    'martie',
    'aprilie',
    'mai',
    'iunie',
    'iulie',
    'august',
    'septembrie',
    'octombrie',
    'noiembrie',
    'decembrie',
  ],
  monthNamesShort: [
    'ian.',
    'feb.',
    'mar.',
    'apr.',
    'mai',
    'iun.',
    'iul.',
    'aug.',
    'sept.',
    'oct.',
    'nov.',
    'dec.',
  ],
  firstDayOfWeek: 1,
  weekHeader: 'Spt',
  today: 'Azi',
  clear: 'Golește',
};

/** Numele englezești ale calendarului, pentru revenirea la `en`. */
const EN_CALENDAR = {
  dayNames: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
  dayNamesShort: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
  dayNamesMin: ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'],
  monthNames: [
    'January',
    'February',
    'March',
    'April',
    'May',
    'June',
    'July',
    'August',
    'September',
    'October',
    'November',
    'December',
  ],
  monthNamesShort: [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec',
  ],
  firstDayOfWeek: 0,
  weekHeader: 'Wk',
  today: 'Today',
  clear: 'Clear',
};

/** Pagina Program: calendar pe zile, cu cronologia zilei alese. */
@Component({
  selector: 'app-itinerary',
  imports: [DatePicker, FormsModule, ItineraryTimeline, Menu, Skeleton, EventSelect],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './itinerary.html',
  styleUrl: './itinerary.css',
})
export class Itinerary {
  private readonly i18n: I18nService = inject(I18nService);
  private readonly primeng: PrimeNG = inject(PrimeNG);

  protected get ro(): Dict {
    return this.i18n.dict();
  }

  protected readonly store: ItineraryStore = inject(ItineraryStore);
  protected readonly eventContext: EventContextService = inject(EventContextService);
  protected readonly shortcuts: ShortcutService = inject(ShortcutService);
  private readonly toast: ToastService = inject(ToastService);
  private readonly dialogs: DialogService = inject(DialogService);
  private readonly host: ElementRef<HTMLElement> = inject(ElementRef);
  private readonly injector: Injector = inject(Injector);
  private readonly menu = viewChild<Menu>('menu');

  /** Meniul contextual al rândului (editare, ștergere). */
  protected readonly rowMenu = model<MenuItem[]>([]);

  /** Ziua aleasă din calendar; fără alegere, se folosește ziua implicită. */
  private readonly pickedDay = signal<string | undefined>(undefined);

  /** Desfășurarea secțiunii „Fără zi”; `null` = implicit (deschisă dacă nu există zile). */
  private readonly undatedOpenState = signal<boolean | null>(null);

  /** Calendarul este desfășurat pe ecranele înguste. */
  protected readonly calendarOpen = signal(false);

  /** Evenimentul selectat, din lista încărcată. */
  protected readonly selectedEvent = computed<Event | null>(() => {
    const id: number | null = this.eventContext.selectedId();
    return this.eventContext.events().find((event: Event) => event.id === id) ?? null;
  });

  /** Ziua implicită: data evenimentului, prima zi cu puncte sau azi. */
  protected readonly defaultDay = computed<string>(() => {
    const candidates: string[] = [this.selectedEvent()?.date, this.store.firstDayDate()].filter(
      (value): value is string => typeof value === 'string',
    );
    return candidates[0] ?? toIsoDate(new Date());
  });

  /** Ziua afișată în panoul din dreapta. */
  protected readonly selectedDay = computed<string>(() => this.pickedDay() ?? this.defaultDay());

  /** Rândurile zilei alese, cu indiciul de ordine. */
  protected readonly dayRows = computed(() => flagOutOfOrder(this.store.itemsForDay(this.selectedDay())));

  /** Identificatorii rândurilor zilei alese, în ordinea de afișare. */
  protected readonly dayIds = computed<readonly number[]>(() =>
    this.dayRows().map((row) => row.item.id),
  );

  /** Rândurile punctelor fără zi, cu indiciul de ordine. */
  protected readonly undatedRows = computed(() => flagOutOfOrder(this.store.undatedItems()));

  /** Identificatorii rândurilor fără zi, în ordinea de afișare. */
  protected readonly undatedIds = computed<readonly number[]>(() =>
    this.undatedRows().map((row) => row.item.id),
  );

  /** Secțiunea „Fără zi” e deschisă: la cerere sau când nu există puncte pe zile. */
  protected readonly undatedOpen = computed<boolean>(
    () => this.undatedOpenState() ?? this.dayRows().length === 0,
  );

  /** Antetul zilei: data formatată (ex. „12 iunie 2026”). */
  protected readonly dayTitle = computed<string>(() =>
    formatDateLong(this.selectedDay(), this.i18n.locale()),
  );

  /** Eticheta cu numărul de puncte ale zilei. */
  protected readonly dayCountText = computed<string>(() => {
    const count: number = this.dayRows().length;
    return count === 1
      ? this.ro.itinerary.dayCountOne
      : this.ro.itinerary.dayCountMany.replace('{N}', String(count));
  });

  /** Data zilei alese ca `Date`, pentru calendarul inline. */
  protected readonly selectedDayDate = computed<Date | null>(() => parseIsoDate(this.selectedDay()));

  /** Luna vizibilă implicită în calendar: data evenimentului, prima zi sau azi. */
  protected readonly calendarDefaultDate = computed<Date>(() => {
    const candidates: (string | null | undefined)[] = [
      this.selectedEvent()?.date,
      this.store.firstDayDate(),
    ];
    const earliest: string | undefined = candidates
      .filter((value): value is string => typeof value === 'string')
      .sort()[0];
    return parseIsoDate(earliest) ?? new Date();
  });

  /** Numărul de puncte pentru o zi din calendar, pentru marcaj. */
  protected countFor(meta: { day: number; month: number; year: number }): number {
    return this.store.dayCounts().get(toIsoDate(new Date(meta.year, meta.month, meta.day))) ?? 0;
  }

  /** Combinația afișată pentru crearea rapidă (mod+N). */
  protected readonly newKeyshortcuts = computed<string>(() =>
    this.shortcuts.ariaKeyshortcuts({ key: 'n', mod: true }),
  );

  constructor() {
    // Reîncarcă programul când se schimbă evenimentul selectat.
    effect(() => {
      this.eventContext.selectedId();
      untracked(() => void this.store.load());
    });
    // Numele calendarului PrimeNG, sincron cu limba activă.
    effect(() => {
      const lang = this.i18n.lang();
      untracked(() => this.primeng.setTranslation(lang === 'en' ? EN_CALENDAR : RO_CALENDAR));
    });
    const off: () => void = this.shortcuts.register({ key: 'n', mod: true }, () =>
      this.openCreate(),
    );
    inject(DestroyRef).onDestroy(off);
  }

  /** Deschide foaia de creare a unui punct, cu ziua aleasă precompletată. */
  protected openCreate(): void {
    const data: ItineraryDialogData = { item: null, defaultDay: this.selectedDay() };
    void this.dialogs.open<ItineraryFormValue>(ItineraryDialog, {
      heading: this.ro.itinerary.createTitle,
      data,
    });
  }

  /** Deschide foaia de editare pentru un punct. */
  protected openEdit(item: ItineraryItem): void {
    void this.dialogs.open<ItineraryFormValue>(ItineraryDialog, {
      heading: this.ro.itinerary.editTitle,
      data: { item },
    });
  }

  /** Șterge un punct; store-ul oferă anularea care păstrează poziția. */
  protected deleteItem(item: ItineraryItem): void {
    void this.store.remove(item.id).catch((cause: unknown) => {
      this.toast.error(appErrorMessage(cause, this.ro));
    });
  }

  /** Sortează programul după oră; store-ul oferă anularea. */
  protected sortByTime(): void {
    void this.store.sortByTime().catch((cause: unknown) => {
      this.toast.error(appErrorMessage(cause, this.ro));
    });
  }

  /** Deschide meniul contextual al rândului. */
  protected openRowMenu({ event, item }: RowMenuRequest): void {
    this.rowMenu.set([
      {
        label: this.ro.itinerary.editButton,
        icon: 'pi pi-pencil',
        command: () => this.openEdit(item),
      },
      {
        label: this.ro.itinerary.deleteButton,
        icon: 'pi pi-trash',
        command: () => this.deleteItem(item),
      },
    ]);
    this.menu()?.toggle(event);
  }

  /** Aplică alegerea din selectorul evenimentului din starea goală. */
  protected onPick(id: number | null): void {
    if (id !== null) {
      this.eventContext.select(id);
    }
  }

  /** Alege o zi din calendar; același click pe ziua selectată o deselectează. */
  protected onPickDay(value: Date | Date[] | null): void {
    const date: Date | null = Array.isArray(value) ? (value[0] ?? null) : value;
    this.pickedDay.set(toIsoDate(date) || undefined);
    this.calendarOpen.set(false);
  }

  /** Deschide sau închide secțiunea „Fără zi”. */
  protected toggleUndated(): void {
    this.undatedOpenState.set(!this.undatedOpen());
  }

  /** Comută desfășurarea calendarului pe ecranele înguste. */
  protected toggleCalendar(): void {
    this.calendarOpen.update((open: boolean) => !open);
  }

  /** Data evenimentului afișată, cu „~” când este doar estimată. */
  protected eventDateText(event: Event): string {
    if (!event.date) {
      return '';
    }
    return formatEventDate(event.date, event.isEstimated);
  }

  /** Reordonează prin glisare sau Alt+Săgeată, reinserând submulțimea vizibilă. */
  protected async onItemMoved(event: DragReorderEvent): Promise<void> {
    this.scheduleFocus(event.id);
    await this.store.reorderVisible(event.orderedIds);
    this.scheduleFocus(event.id);
  }

  /** Refocalizează cardul mutat, căci Timeline-ul reface nodurile la reordonare. */
  private scheduleFocus(id: number): void {
    afterNextRender(
      () => {
        const card: HTMLElement | null = this.host.nativeElement.querySelector(
          `[data-item-id="${id}"]`,
        );
        card?.focus();
      },
      { injector: this.injector },
    );
  }
}
