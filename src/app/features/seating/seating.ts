import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  model,
  OnDestroy,
  signal,
  Signal,
  viewChild,
} from '@angular/core';

import { FormsModule } from '@angular/forms';
import { Menu } from 'primeng/menu';
import { MenuItem } from 'primeng/api';
import { Select } from 'primeng/select';
import { Skeleton } from 'primeng/skeleton';
import { TooltipModule } from 'primeng/tooltip';

import { Dict } from '../../core/i18n/dict';
import { I18nService } from '../../core/i18n/i18n.service';
import { Nomenclature } from '../../core/models';
import { EventContextService } from '../../core/services/event-context.service';
import { ConfirmService } from '../../core/services/confirm.service';
import { ShortcutService } from '../../core/services/shortcut.service';
import { ToastService } from '../../core/services/toast.service';
import { SeatingStore, SeatingSegment } from '../../core/seating.store';
import { GuestsStore } from '../../core/guests.store';
import {
  SeatingGuest,
  SeatingTable,
  SeatingSummary,
  SeatPosition,
} from '../../core/models';
import { appErrorMessage } from '../../core/app-error';
import { computeSeatLayout, SeatLayout, SeatPoint, SEAT_SIZE_PERCENT, TableShape } from '../../shared/util/seat-layout.util';
import { constrainSeatPosition, SeatTrack, seatTrackAt } from '../../shared/util/seat-constraint.util';
import { applySeatGap } from '../../shared/util/seat-gap.util';
import { seatInitials } from '../../shared/util/seating.util';
import { DialogService } from '../../shared/dialog/dialog.service';
import { Field } from '../../shared/ui/field/field';
import { SeatingDropTarget } from '../../shared/util/seating-drop.util';
import { DragGuest, DropTarget } from './seating-drag';
import { TableConfigureDialog, TableConfigureValue } from './table-configure-dialog';
import { SeatPickerDialog } from './seat-picker-dialog';
import { MoveTableDialog } from './move-table-dialog';
import { SeatingPlan } from './seating-plan';

/** Un loc desenat în jurul mesei, cu invitatul care îl ocupă. */
interface DrawnSeat {
  readonly index: number;
  readonly x: number;
  readonly y: number;
  readonly guest: SeatingGuest | null;
}

/** Previzualizarea unui loc tras: poziția limitată și axa de deplasare. */
interface SeatPreview {
  readonly seatIndex: number;
  readonly x: number;
  readonly y: number;
  readonly track: SeatTrack;
}

/** O opțiune pentru selectoarele PrimeNG (valoare + etichetă). */
interface SelectOption {
  readonly value: number;
  readonly label: string;
}

/** O opțiune cu valoare textuală (statusul invitației). */
interface StringOption {
  readonly value: string;
  readonly label: string;
}

/** Pagina Distribuire mese: listă de invitați, bandă de statistici, mese și editorul mesei. */
@Component({
  selector: 'app-seating',
  imports: [FormsModule, Menu, Select, Skeleton, TooltipModule, Field, DragGuest, DropTarget, SeatingPlan],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './seating.html',
  styleUrl: './seating.css',
})
export class Seating implements OnDestroy {
  private readonly i18n: I18nService = inject(I18nService);
  protected readonly store: SeatingStore = inject(SeatingStore);
  private readonly guestsStore: GuestsStore = inject(GuestsStore);
  protected readonly eventContext: EventContextService = inject(EventContextService);
  protected readonly shortcuts: ShortcutService = inject(ShortcutService);
  private readonly toast: ToastService = inject(ToastService);
  private readonly dialogs: DialogService = inject(DialogService);
  private readonly confirm: ConfirmService = inject(ConfirmService);

  protected get ro(): Dict {
    return this.i18n.dict();
  }

  /** Masa selectată în editor. */
  private readonly selectedIdState = signal<number | null>(null);
  /** Modul paginii: lista meselor sau planul de sală. */
  protected readonly mode = signal<'tables' | 'plan'>('tables');
  /** `true` când panoul de filtre al listei este deschis. */
  protected readonly filtersOpen = signal<boolean>(false);
  /** `true` când lista de invitați este restrânsă pe ecrane înguste. */
  protected readonly guestPanelOpen = signal<boolean>(false);
  /** Textul anunțat în regiunea live pentru repoziționarea locurilor. */
  protected readonly liveText = signal<string>('');
  /** Previzualizarea locului tras, cât timp dragul e activ. */
  protected readonly seatPreview = signal<SeatPreview | null>(null);
  /** Axa afișată lângă indicații după o deplasare cu tastatura. */
  protected readonly seatAxis = signal<SeatTrack | null>(null);

  private axisTimer: ReturnType<typeof setTimeout> | null = null;

  /** Meniul contextual al rândului de invitat. */
  protected readonly rowMenu = model<MenuItem[]>([]);
  /** Meniul contextual al unui loc ocupat. */
  protected readonly seatMenu = model<MenuItem[]>([]);

  /** Mesele evenimentului. */
  protected readonly tables: Signal<readonly SeatingTable[]> = this.store.tables;
  /** Invitații după filtrele curente. */
  protected readonly guests: Signal<readonly SeatingGuest[]> = this.store.guests;
  /** Sumarul așezării. */
  protected readonly summary: Signal<SeatingSummary | null> = this.store.summary;
  /** `true` cât timp se încarcă. */
  protected readonly loading: Signal<boolean> = this.store.loading;
  /** `true` când nu există un eveniment selectat. */
  protected readonly emptyEvent: Signal<boolean> = this.store.empty;
  /** Eticheta contorului „N neașezați din M”. */
  protected readonly counterLabel: Signal<string> = this.store.counterLabel;

  /** Masa selectată, sau `null`. */
  protected readonly selectedTable: Signal<SeatingTable | null> = computed<SeatingTable | null>(
    () => {
      const id: number | null = this.selectedIdState();
      if (id === null) {
        return null;
      }
      return this.store.tables().find((table: SeatingTable) => table.id === id) ?? null;
    },
  );

  /** Geometria mesei selectate. */
  protected readonly layout: Signal<SeatLayout | null> = computed<SeatLayout | null>(() => {
    const table: SeatingTable | null = this.selectedTable();
    if (table === null) {
      return null;
    }
    return computeSeatLayout(table.shape as TableShape, table.seats, table.layout);
  });

  /** Locurile desenate, în ordinea indicelui. */
  protected readonly drawnSeats: Signal<readonly DrawnSeat[]> = computed<readonly DrawnSeat[]>(() => {
    const table: SeatingTable | null = this.selectedTable();
    const layout: SeatLayout | null = this.layout();
    if (table === null || layout === null) {
      return [];
    }
    const bySeat = new Map<number, SeatingGuest>();
    for (const guest of this.store.allGuests()) {
      const assignment = guest.assignment;
      if (assignment !== null && assignment.tableId === table.id) {
        bySeat.set(assignment.seatIndex, guest);
      }
    }
    return layout.seats.map((point, index) => ({
      index,
      x: point.x,
      y: point.y,
      guest: bySeat.get(index) ?? null,
    }));
  });

  /** Lățimea minimă a scenei, ca locurile să nu se suprapună la 20 de locuri. */
  protected readonly stageMinWidth: Signal<number> = computed<number>(() => {
    const table: SeatingTable | null = this.selectedTable();
    if (table === null) {
      return 340;
    }
    return table.shape === 'head' || table.shape === 'rectangle'
      ? Math.max(340, table.seats * 44)
      : 340;
  });

  /** Opțiunile filtrului de status. */
  protected readonly statusOptions: Signal<readonly StringOption[]> = computed<readonly StringOption[]>(
    () =>
      this.guestsStore.nomenclatures().statuses.map((item: Nomenclature) => ({
        value: item.code,
        label: item.label,
      })),
  );

  /** Opțiunile filtrului de grup, deduse din invitații încărcați. */
  protected readonly groupOptions: Signal<readonly SelectOption[]> = computed<readonly SelectOption[]>(() => {
    const seen = new Map<number, string>();
    for (const guest of this.store.allGuests()) {
      if (guest.groupId !== null && guest.groupName !== null && !seen.has(guest.groupId)) {
        seen.set(guest.groupId, guest.groupName);
      }
    }
    return [...seen].map(([value, label]) => ({ value, label }));
  });

  /** `true` când există cel puțin o masă. */
  protected readonly hasTables: Signal<boolean> = computed(() => this.store.tables().length > 0);

  /** Combinația afișată pentru căutare (mod+F). */
  protected readonly searchKeyshortcuts = computed<string>(() =>
    this.shortcuts.ariaKeyshortcuts({ key: 'f', mod: true }),
  );

  private searchInput: HTMLInputElement | null = null;

  /** Meniul contextual al locului ocupat, comutat la clic. */
  private readonly seatMenuEl = viewChild<Menu>('seatMenuEl');

  /** Banda de carduri, limitată la două rânduri. */
  private readonly cardsBand = viewChild<ElementRef<HTMLElement>>('cardsBand');

  constructor() {
    void this.store.load();
    void this.guestsStore.ensureNomenclatures();
    this.registerShortcuts();
    window.addEventListener('resize', this.onWindowResize, { passive: true });
    afterRenderEffect(() => {
      this.tables();
      this.cardsBand();
      this.capCardsBand();
    });
  }

  private readonly onWindowResize = (): void => this.capCardsBand();

  /** Limitează banda la înălțimea a două rânduri de carduri, ca să defileze. */
  private capCardsBand(): void {
    const band: HTMLElement | null = this.cardsBand()?.nativeElement ?? null;
    if (band === null) {
      return;
    }
    const children: HTMLElement[] = Array.from(band.children) as HTMLElement[];
    const bandTop: number = band.getBoundingClientRect().top - band.scrollTop;
    const tops: number[] = [
      ...new Set(
        children.map((child: HTMLElement) =>
          Math.round(child.getBoundingClientRect().top - bandTop),
        ),
      ),
    ].sort((a: number, b: number) => a - b);
    if (tops.length <= 2 || children.length === 0) {
      band.style.maxHeight = '';
      return;
    }
    const style: CSSStyleDeclaration = getComputedStyle(band);
    const px = (value: string): number => Number.parseFloat(value) || 0;
    const firstTop: number = Math.round(children[0].getBoundingClientRect().top - bandTop);
    const contentHeight: number = tops[2] - px(style.rowGap) - firstTop;
    const maxHeight: string = `${Math.ceil(
      contentHeight + px(style.paddingTop) + px(style.paddingBottom) +
        px(style.borderTopWidth) + px(style.borderBottomWidth),
    )}px`;
    if (band.style.maxHeight !== maxHeight) {
      band.style.maxHeight = maxHeight;
    }
  }

  /** Înregistrează scurtăturile paginii și le retrage la distrugere. */
  private registerShortcuts(): void {
    const unregister: (() => void)[] = [
      this.shortcuts.register({ key: 'n', mod: true }, () => this.openCreate()),
      this.shortcuts.register({ key: 'f', mod: true }, () => this.focusSearch()),
    ];
    inject(DestroyRef).onDestroy(() => {
      for (const off of unregister) {
        off();
      }
    });
  }

  /** Setează elementul de căutare pentru focusarea cu mod+F. */
  protected registerSearch(el: HTMLInputElement): void {
    this.searchInput = el;
  }

  /** Pune focusul pe câmpul de căutare. */
  protected focusSearch(): void {
    this.searchInput?.focus();
  }

  /** Schimbă textul căutat (filtru local). */
  protected onSearch(value: string): void {
    this.store.setSearch(value);
  }

  /** Schimbă segmentul listei. */
  protected setSegment(value: SeatingSegment): void {
    this.store.setSegment(value);
  }

  /** Schimbă filtrul de status. */
  protected onStatusFilter(value: string | null): void {
    this.store.setStatusFilter(value);
  }

  /** Schimbă filtrul de grup. */
  protected onGroupFilter(value: number | null): void {
    this.store.setGroupFilter(value);
  }

  /** Comută între lista meselor și planul de sală. */
  protected setMode(value: 'tables' | 'plan'): void {
    this.mode.set(value);
  }

  /** Comută panoul de filtre. */
  protected toggleFilters(): void {
    this.filtersOpen.update((open: boolean) => !open);
  }

  /** Comută restrângerea listei pe ecrane înguste. */
  protected toggleGuestPanel(): void {
    this.guestPanelOpen.update((open: boolean) => !open);
  }

  /** Selectează masa pentru editor. */
  protected selectTable(id: number): void {
    this.seatPreview.set(null);
    this.selectedIdState.set(id);
  }

  /** Deschide foaia de creare a unei mese. */
  protected openCreate(): void {
    void this.dialogs
      .open<TableConfigureValue, TableConfigureDialogData>(TableConfigureDialog, {
        heading: this.ro.seating.configure.createTitle,
        data: { table: null },
      })
      .then((value: TableConfigureValue | null) => {
        if (value === null) {
          return;
        }
        const name: string = value.name.trim();
        const created: SeatingTable | undefined = this.store
          .tables()
          .find((table: SeatingTable) => table.name === name);
        if (created) {
          this.selectedIdState.set(created.id);
        }
      });
  }

  /** Deschide foaia de configurare a mesei selectate. */
  protected openConfigure(table: SeatingTable): void {
    void this.dialogs.open<TableConfigureValue, TableConfigureDialogData>(TableConfigureDialog, {
      heading: this.ro.seating.configure.editTitle,
      data: { table },
    });
  }

  /** Șterge masa după confirmare, cu enumerarea invitaților așezați. */
  protected deleteTable(table: SeatingTable): void {
    const seated: readonly SeatingGuest[] = this.store
      .allGuests()
      .filter((guest: SeatingGuest) => guest.assignment?.tableId === table.id);
    const message: string =
      seated.length === 0
        ? this.ro.seating.configure.deleteMessageZero.replace('{NAME}', table.name)
        : `${this.ro.seating.configure.deleteMessage
            .replace('{NAME}', table.name)
            .replace('{N}', String(seated.length))}\n${this.namesPreview(seated)}`;
    void this.confirm
      .confirm({ title: this.ro.seating.configure.deleteTitle, message, danger: true })
      .then((ok: boolean) => {
        if (!ok) {
          return;
        }
        this.selectedIdState.set(null);
        void this.store.deleteTable(table.id).catch((cause: unknown) => {
          this.toast.error(appErrorMessage(cause, this.ro));
        });
      });
  }

  /** Deschide foaia „Alege invitat” pentru un loc liber. */
  protected openSeatPicker(table: SeatingTable, seatIndex: number): void {
    void this.dialogs
      .open<number, SeatPickerData>(SeatPickerDialog, {
        heading: this.ro.seating.picker.title,
        form: false,
        data: { tableId: table.id, seatIndex },
      })
      .then((guestId: number | null) => {
        if (guestId !== null) {
          void this.move(guestId, table.id, seatIndex);
        }
      });
  }

  /** Deschide meniul unui loc ocupat. */
  protected openSeatMenu(event: MouseEvent, table: SeatingTable, seat: DrawnSeat): void {
    const guest: SeatingGuest | null = seat.guest;
    if (guest === null) {
      return;
    }
    this.seatMenu.set([
      {
        label: this.ro.seating.seatMenu.remove,
        icon: 'pi pi-sign-out',
        command: () => void this.unseat(guest),
      },
      {
        label: this.ro.seating.seatMenu.move,
        icon: 'pi pi-arrow-right-arrow-left',
        command: () => void this.openMove(guest),
      },
    ]);
  }

  /** Tratează clic pe un loc: liber deschide selectorul, ocupat deschide meniul. */
  protected onSeatClick(event: MouseEvent, table: SeatingTable, seat: DrawnSeat): void {
    if (seat.guest === null) {
      this.openSeatPicker(table, seat.index);
      return;
    }
    this.openSeatMenu(event, table, seat);
    this.seatMenuEl()?.toggle(event);
  }

  /** Deschide foaia de mutare la altă masă. */
  private async openMove(guest: SeatingGuest): Promise<void> {
    const tableId: number | null = await this.dialogs.open<number, MoveTableData>(MoveTableDialog, {
      heading: this.ro.seating.move.title,
      form: false,
      data: { guestId: guest.id, currentTableId: guest.assignment?.tableId ?? null },
    });
    if (tableId !== null) {
      await this.store.seatFirstFree(guest.id, tableId);
    }
  }

  /** Așază un invitat în locul ales. */
  private async move(guestId: number, tableId: number, seatIndex: number): Promise<void> {
    try {
      await this.store.move(guestId, tableId, seatIndex);
    } catch (cause) {
      this.toast.error(appErrorMessage(cause, this.ro));
    }
  }

  /** Scoate un invitat de la masă. */
  private async unseat(guest: SeatingGuest): Promise<void> {
    try {
      await this.store.unseat(guest.id);
    } catch (cause) {
      this.toast.error(appErrorMessage(cause, this.ro));
    }
  }

  /** Rezolvă și execută comanda de așezare pentru un drop valid. */
  protected onGuestDrop(target: SeatingDropTarget, guestId: number): void {
    void this.store.dropOn(target, { guestId }).catch((cause: unknown) => {
      this.toast.error(appErrorMessage(cause, this.ro));
    });
  }

  /** Anunță mutarea unei mese pe plan în regiunea live. */
  protected onPlanMoved(event: { tableId: number; x: number; y: number }): void {
    const name: string =
      this.store.tables().find((table: SeatingTable) => table.id === event.tableId)?.name ?? '';
    this.liveText.set(
      this.ro.seating.plan.moved
        .replace('{NAME}', name)
        .replace('{X}', String(Math.round(event.x)))
        .replace('{Y}', String(Math.round(event.y))),
    );
  }

  /** Selectează masa din plan și deschide configurarea ei. */
  protected configureFromPlan(table: SeatingTable): void {
    this.selectTable(table.id);
    this.openConfigure(table);
  }

  /** Anunță duplicarea unei mese în regiunea live. */
  protected onPlanDuplicated(event: { name: string; x: number; y: number }): void {
    this.liveText.set(
      this.ro.seating.plan.duplicated
        .replace('{NAME}', event.name)
        .replace('{X}', String(Math.round(event.x)))
        .replace('{Y}', String(Math.round(event.y))),
    );
  }

  /** Așază invitatul tras pe o masă din plan. */
  protected onPlanGuestDrop(event: { tableId: number; guestId: number }): void {
    this.onGuestDrop(this.tableTarget(event.tableId), event.guestId);
  }

  /** Salvează poziția fixă a unui loc tras în scenă, limitată la conturul mesei. */
  protected onSeatMove(table: SeatingTable, seatIndex: number, x: number, y: number): void {
    this.seatPreview.set(null);
    const shape: TableShape = table.shape as TableShape;
    const point: SeatPoint = constrainSeatPosition(shape, x, y);
    const resolved: SeatPoint | null = applySeatGap(
      seatTrackAt(shape, point),
      point,
      this.otherSeatPositions(seatIndex),
      SEAT_SIZE_PERCENT + table.seatGap,
      shape,
    );
    if (resolved === null) {
      return;
    }
    void this.store.moveSeat(table.id, seatIndex, resolved.x, resolved.y).catch((cause: unknown) => {
      this.toast.error(appErrorMessage(cause, this.ro));
    });
  }

  /** Pozițiile celorlalte locuri ale mesei selectate. */
  private otherSeatPositions(seatIndex: number): readonly SeatPoint[] {
    return (this.layout()?.seats ?? []).filter(
      (_point: SeatPoint, index: number) => index !== seatIndex,
    );
  }

  /** Arată previzualizarea locului tras la poziția limitată de contur și de spațiu. */
  protected onSeatOver(event: { seatIndex: number; x: number; y: number }): void {
    const table: SeatingTable | null = this.selectedTable();
    if (table === null) {
      return;
    }
    const shape: TableShape = table.shape as TableShape;
    const point: SeatPoint = constrainSeatPosition(shape, event.x, event.y);
    const track: SeatTrack = seatTrackAt(shape, point);
    const resolved: SeatPoint | null =
      applySeatGap(
        track,
        point,
        this.otherSeatPositions(event.seatIndex),
        SEAT_SIZE_PERCENT + table.seatGap,
        shape,
      ) ?? point;
    this.seatPreview.set({
      seatIndex: event.seatIndex,
      x: resolved.x,
      y: resolved.y,
      track,
    });
  }

  /** Ascunde previzualizarea când locul tras părăsește scena. */
  protected onSeatLeave(): void {
    this.seatPreview.set(null);
  }

  /** Eticheta localizată a axei de deplasare. */
  protected axisLabel(track: SeatTrack): string {
    if (track.kind === 'ring') {
      return this.ro.seating.seat.axis.ring;
    }
    return track.orientation === 'horizontal'
      ? this.ro.seating.seat.axis.horizontal
      : this.ro.seating.seat.axis.vertical;
  }

  /** Afișează axa curentă și o ascunde după ultima deplasare cu tastatura. */
  private showAxis(track: SeatTrack): void {
    this.seatAxis.set(track);
    if (this.axisTimer !== null) {
      clearTimeout(this.axisTimer);
    }
    this.axisTimer = setTimeout(() => {
      this.axisTimer = null;
      this.seatAxis.set(null);
    }, 1200);
  }

  ngOnDestroy(): void {
    if (this.axisTimer !== null) {
      clearTimeout(this.axisTimer);
      this.axisTimer = null;
    }
    window.removeEventListener('resize', this.onWindowResize);
  }

  /** Golește pozițiile fixe ale mesei, păstrând distribuția pe părți. */
  protected resetLayout(table: SeatingTable): void {
    const id: number = table.id;
    const saved: readonly SeatPosition[] = table.layout?.positions ?? [];
    void this.store.resetLayout(id).then(
      () => {
        this.toast.undo(this.ro.seating.editor.resetDone, () => {
          void this.restoreSeatPositions(id, saved);
        });
      },
      (cause: unknown) => {
        this.toast.error(appErrorMessage(cause, this.ro));
      },
    );
  }

  /** Repune pozițiile fixe șterse de „Așează automat”, una câte una. */
  private async restoreSeatPositions(
    tableId: number,
    saved: readonly SeatPosition[],
  ): Promise<void> {
    if (saved.length === 0) {
      return;
    }
    try {
      for (const spot of saved) {
        await this.store.moveSeat(tableId, spot.seatIndex, spot.x, spot.y);
      }
    } catch (cause: unknown) {
      this.toast.error(appErrorMessage(cause, this.ro));
    }
  }

  /** Mută un loc cu tastatura, cu pas de 1% (Shift 5%), și anunță noua poziție. */
  protected onSeatKey(event: KeyboardEvent, table: SeatingTable, seat: DrawnSeat): void {
    const step: number = event.shiftKey ? 5 : 1;
    let dx = 0;
    let dy = 0;
    switch (event.key) {
      case 'ArrowLeft':
        dx = -step;
        break;
      case 'ArrowRight':
        dx = step;
        break;
      case 'ArrowUp':
        dy = -step;
        break;
      case 'ArrowDown':
        dy = step;
        break;
      default:
        return;
    }
    event.preventDefault();
    const rawX: number = this.clamp(seat.x + dx);
    const rawY: number = this.clamp(seat.y + dy);
    const shape: TableShape = table.shape as TableShape;
    const point: SeatPoint = constrainSeatPosition(shape, rawX, rawY);
    const track: SeatTrack = seatTrackAt(shape, point);
    this.showAxis(track);
    const resolved: SeatPoint | null = applySeatGap(
      track,
      point,
      this.otherSeatPositions(seat.index),
      SEAT_SIZE_PERCENT + table.seatGap,
      shape,
    );
    if (resolved === null || (resolved.x === seat.x && resolved.y === seat.y)) {
      return;
    }
    const id: number = table.id;
    const index: number = seat.index;
    void this.store.moveSeat(id, index, resolved.x, resolved.y).then(
      () => {
        this.announce(
          this.ro.seating.editor.movedSeat
            .replace('{N}', String(index + 1))
            .replace('{X}', String(Math.round(resolved.x)))
            .replace('{Y}', String(Math.round(resolved.y))),
        );
      },
      (cause: unknown) => {
        this.toast.error(appErrorMessage(cause, this.ro));
      },
    );
  }

  /** Anunță în regiunea live textul dat. */
  private announce(text: string): void {
    this.liveText.set(text);
  }

  /** Încadrează un procent în intervalul 0..100. */
  private clamp(value: number): number {
    if (!Number.isFinite(value)) {
      return 0;
    }
    return Math.min(100, Math.max(0, value));
  }

  /** Ținta unui loc din masă. */
  protected seatTarget(tableId: number, seatIndex: number): SeatingDropTarget {
    return { kind: 'seat', tableId, seatIndex };
  }

  /** Ținta unui card de masă. */
  protected tableTarget(tableId: number): SeatingDropTarget {
    return { kind: 'table_card', tableId };
  }

  /** Ținta panoului de invitați. */
  protected readonly guestPanelTarget: SeatingDropTarget = { kind: 'guest_panel' };

  /** Așază un invitat în primul loc liber al mesei selectate. */
  protected seatFirstFree(guest: SeatingGuest): void {
    const table: SeatingTable | null = this.selectedTable();
    if (table === null) {
      return;
    }
    void this.store.seatFirstFree(guest.id, table.id).catch((cause: unknown) => {
      this.toast.error(appErrorMessage(cause, this.ro));
    });
  }

  /** Așază tot grupul invitatului la masa selectată. */
  protected seatGroup(guest: SeatingGuest): void {
    const table: SeatingTable | null = this.selectedTable();
    if (table === null || guest.groupId === null) {
      return;
    }
    void this.store.seatGroup(guest.groupId, table.id).catch((cause: unknown) => {
      this.toast.error(appErrorMessage(cause, this.ro));
    });
  }

  /** Deschide meniul contextual al rândului. */
  protected openRowMenu(event: MouseEvent, guest: SeatingGuest): void {
    const items: MenuItem[] = [];
    const table: SeatingTable | null = this.selectedTable();
    if (table !== null && guest.assignment === null) {
      items.push({
        label: this.ro.seating.guestList.seat,
        icon: 'pi pi-plus',
        command: () => this.seatFirstFree(guest),
      });
    }
    if (table !== null && guest.groupId !== null) {
      items.push({
        label: this.ro.seating.guestList.seatGroup,
        icon: 'pi pi-users',
        command: () => this.seatGroup(guest),
      });
    }
    this.rowMenu.set(items);
  }

  /** Eticheta formei mesei. */
  protected shapeLabel(shape: string): string {
    return this.ro.seating.shape[shape as keyof Dict['seating']['shape']] ?? shape;
  }

  /** Pictograma formei mesei. */
  protected shapeIcon(shape: string): string {
    switch (shape) {
      case 'round':
        return 'pi pi-circle';
      case 'oval':
        return 'pi pi-ellipse';
      case 'square':
        return 'pi pi-stop';
      case 'rectangle':
        return 'pi pi-minus';
      case 'head':
        return 'pi pi-bars';
      default:
        return 'pi pi-circle';
    }
  }

  /** Eticheta unui status de invitație. */
  protected statusLabel(code: string): string {
    return (
      this.guestsStore.nomenclatures().statuses.find((item: Nomenclature) => item.code === code)
        ?.label ?? code
    );
  }

  /** Eticheta unei părți, după identificator. */
  protected sideLabel(sideId: number): string {
    return (
      this.guestsStore.nomenclatures().sides.find((item: Nomenclature) => item.id === sideId)
        ?.label ?? ''
    );
  }

  /** Textul compoziției pe părți al unei mese. */
  protected composition(table: SeatingTable): string {
    return table.sides
      .map((side) => `${this.sideLabel(side.sideId)}: ${side.count}`)
      .join(' · ');
  }

  /** Numele grupurilor unei mese (maximum afișat reglat în template). */
  protected groupNames(table: SeatingTable): readonly string[] {
    return table.groups.map((group) => group.name);
  }

  /** Numărul de locuri ocupate, pentru raportul mesei. */
  protected ratio(table: SeatingTable): string {
    return this.ro.seating.card.ratio
      .replace('{SEATED}', String(table.seatedCount))
      .replace('{SEATS}', String(table.seats));
  }

  /** Procentul de ocupare al mesei, pentru bara de progres. */
  protected tablePercent(table: SeatingTable): number {
    return table.seats === 0 ? 0 : Math.round((table.seatedCount / table.seats) * 100);
  }

  /** Eticheta ARIA a unui loc liber. */
  protected freeSeatAria(table: SeatingTable, index: number): string {
    return this.ro.seating.seat.freeAria
      .replace('{N}', String(index + 1))
      .replace('{TABLE}', table.name);
  }

  /** Eticheta ARIA a unui loc ocupat. */
  protected occupiedSeatAria(table: SeatingTable, seat: DrawnSeat): string {
    const guest: SeatingGuest | null = seat.guest;
    return this.ro.seating.seat.occupiedAria
      .replace('{NAME}', guest?.displayName ?? '')
      .replace('{N}', String(seat.index + 1))
      .replace('{TABLE}', table.name);
  }

  /** Textul tooltipului unui loc ocupat: doar numele complet. */
  protected seatTooltip(seat: DrawnSeat): string {
    const guest: SeatingGuest | null = seat.guest;
    if (guest === null) {
      return '';
    }
    return guest.isChild ? `${guest.displayName}${this.ro.seating.seat.child}` : guest.displayName;
  }

  /** Inițialele invitatului de pe un loc. */
  protected initials(seat: DrawnSeat): string {
    const guest: SeatingGuest | null = seat.guest;
    return guest === null ? '' : seatInitials(guest.displayName, guest.plusOneOf !== null);
  }

  /** Inițialele unui invitat din listă. */
  protected guestInitials(guest: SeatingGuest): string {
    return seatInitials(guest.displayName, guest.plusOneOf !== null);
  }

  /** Textul așezării unui invitat în listă. */
  protected seatedInfo(guest: SeatingGuest): string {
    const assignment = guest.assignment;
    if (assignment === null) {
      return '';
    }
    return this.ro.seating.guestList.seatedAt
      .replace('{TABLE}', assignment.tableName)
      .replace('{N}', String(assignment.seatIndex + 1));
  }

  /** `true` pentru invitații refuzați. */
  protected isDeclined(guest: SeatingGuest): boolean {
    return guest.statusCode === 'declined';
  }

  /** `trackBy` pentru rândurile listei. */
  protected trackGuest(_index: number, guest: SeatingGuest): number {
    return guest.id;
  }

  /** `trackBy` pentru locurile mesei. */
  protected trackSeat(_index: number, seat: DrawnSeat): number {
    return seat.index;
  }

  /** Primele 5 nume, urmate de „+N” dacă mai sunt. */
  private namesPreview(guests: readonly SeatingGuest[]): string {
    const names: string = guests
      .slice(0, 5)
      .map((guest: SeatingGuest) => guest.displayName)
      .join(', ');
    const rest: number = guests.length - 5;
    return rest > 0
      ? `${names} ${this.ro.seating.editor.groupMore.replace('{N}', String(rest))}`
      : names;
  }
}

/** Datele foii de configurare a mesei. */
interface TableConfigureDialogData {
  readonly table: SeatingTable | null;
}

/** Datele foii „Alege invitat”. */
interface SeatPickerData {
  readonly tableId: number;
  readonly seatIndex: number;
}

/** Datele foii de mutare la altă masă. */
interface MoveTableData {
  readonly guestId: number;
  readonly currentTableId: number | null;
}