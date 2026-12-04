import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';

import { Skeleton } from 'primeng/skeleton';

import { Dict } from '../../core/i18n/dict';
import { I18nService } from '../../core/i18n/i18n.service';
import { SeatingGuest, SeatingTable } from '../../core/models';
import { SeatingStore } from '../../core/seating.store';
import {
  collectPlanGuides,
  PlanGuides,
  PlanGuideTable,
  PlanSnap,
  snapPlanPosition,
} from '../../shared/util/plan-guides.util';
import { computeSeatLayout, TableShape } from '../../shared/util/seat-layout.util';
import { seatInitials } from '../../shared/util/seating.util';
import { SeatingDropTarget } from '../../shared/util/seating-drop.util';
import { isMacPlatform } from '../../shared/util/platform.util';
import { DropTarget } from './seating-drag';

/** Un loc desenat pe plan, cu invitatul care îl ocupă. */
interface PlanSeat {
  readonly index: number;
  readonly x: number;
  readonly y: number;
  readonly guest: SeatingGuest | null;
}

/** O masă pregătită pentru desenare pe plan. */
interface PlanTableView {
  readonly table: SeatingTable;
  readonly width: number;
  readonly aspect: number;
  readonly seats: readonly PlanSeat[];
}

/** Poziția temporară în timpul unui drag. */
interface PlanDrag {
  readonly tableId: number;
  readonly x: number;
  readonly y: number;
}

/** Starea pointerului la începutul unui drag. */
interface PointerDrag {
  readonly pointerId: number;
  readonly tableId: number;
  readonly startX: number;
  readonly startY: number;
  readonly originX: number;
  readonly originY: number;
  readonly host: HTMLButtonElement;
  /** `true` când Ctrl/Cmd e apăsat: se creează o copie, nu se mută masa. */
  readonly duplicate: boolean;
  moved: boolean;
}

/** Copia semi-transparentă care urmează pointerul în timpul unui drag de duplicare. */
interface PlanGhost {
  readonly view: PlanTableView;
  readonly x: number;
  readonly y: number;
}

/** Ghidajele afișate în timpul mutării: crucea pe centrul mesei și axele lipite. */
interface PlanGuideView {
  readonly x: number;
  readonly y: number;
  readonly snapX: number | null;
  readonly snapY: number | null;
}

/** Un rând din lista de scurtături: tastele afișate și acțiunea. */
interface ShortcutRow {
  readonly id: string;
  readonly keys: readonly string[];
  readonly description: string;
}

/** Planul de sală: mesele evenimentului, mutabile cu pointerul și cu tastatura. */
@Component({
  selector: 'app-seating-plan',
  imports: [Skeleton, DropTarget],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './seating-plan.html',
  styleUrl: './seating-plan.css',
})
export class SeatingPlan {
  private readonly i18n: I18nService = inject(I18nService);
  private readonly store: SeatingStore = inject(SeatingStore);

  protected get ro(): Dict {
    return this.i18n.dict();
  }

  /** Mesele evenimentului. */
  readonly tables = input.required<readonly SeatingTable[]>();
  /** Toți invitații încărcați, pentru inițialele de pe locuri. */
  readonly guests = input.required<readonly SeatingGuest[]>();
  /** Masa selectată, partajată cu pagina. */
  readonly selectedId = input<number | null>(null);
  /** `true` cât timp se încarcă. */
  readonly loading = input<boolean>(false);

  /** Emis la selectarea unei mese. */
  readonly selectTable = output<number>();
  /** Emis la cererea de configurare a unei mese. */
  readonly configureRequested = output<SeatingTable>();
  /** Emis la cererea de creare a primei mese. */
  readonly createRequested = output<void>();
  /** Emis la drop-ul unui invitat pe o masă. */
  readonly guestDropped = output<{ tableId: number; guestId: number }>();
  /** Emis după o mutare salvată, pentru regiunea live. */
  readonly moved = output<{ tableId: number; x: number; y: number }>();
  /** Emis după duplicarea unei mese, pentru regiunea live. */
  readonly duplicated = output<{ name: string; x: number; y: number }>();
  /** Emis la cererea de ștergere a unei mese, cu fluxul paginii. */
  readonly deleteRequested = output<SeatingTable>();

  private readonly canvas = viewChild<ElementRef<HTMLElement>>('canvas');
  private readonly shortcutsPanel = viewChild<ElementRef<HTMLElement>>('shortcutsPanel');
  private readonly shortcutsButton = viewChild<ElementRef<HTMLButtonElement>>('shortcutsButton');
  private readonly drag = signal<PlanDrag | null>(null);
  private readonly ghost = signal<PlanGhost | null>(null);
  private pointer: PointerDrag | null = null;

  /** Modificatorul principal afișat: `⌘` pe macOS, `Ctrl` în rest. */
  protected readonly modLabel: string = isMacPlatform(navigator.userAgent) ? '⌘' : 'Ctrl';

  /** `true` când lista de scurtături este deschisă. */
  protected readonly shortcutsOpen = signal(false);
  /** `true` cât timp panoul se închide animat. */
  protected readonly shortcutsClosing = signal(false);

  /** Masa selectată, dacă există. */
  protected readonly selectedTable = computed<SeatingTable | null>(() => {
    const id: number | null = this.selectedId();
    return id === null
      ? null
      : (this.tables().find((table: SeatingTable) => table.id === id) ?? null);
  });

  /** Ghidajele afișate peste plan, cât timp o masă este mutată. */
  protected readonly guides = signal<PlanGuideView | null>(null);
  /** `true` cât timp ghidajele se estompează. */
  protected readonly fading = signal(false);

  /** Toate scurtăturile care funcționează în plan. */
  protected readonly shortcutRows = computed<readonly ShortcutRow[]>(() => {
    const plan = this.ro.seating.plan;
    const mod: string = this.modLabel;
    return [
      { id: 'copy', keys: [mod, plan.keyDrag], description: plan.shortcutsCopy },
      { id: 'duplicate', keys: [mod, 'D'], description: plan.shortcutsDuplicate },
      { id: 'configure', keys: ['Enter'], description: plan.shortcutsConfigure },
      { id: 'move', keys: [plan.keyArrows], description: plan.shortcutsMove },
      { id: 'moveFast', keys: ['Shift', plan.keyArrows], description: plan.shortcutsMoveFast },
      { id: 'delete', keys: ['Delete'], description: plan.shortcutsDelete },
      { id: 'cancel', keys: ['Esc'], description: plan.shortcutsCancel },
    ];
  });

  /** Linia scurtă de sub plan: fără variantele puțin folosite. */
  protected readonly hintRows = computed<readonly ShortcutRow[]>(() =>
    this.shortcutRows().filter(
      (row: ShortcutRow) => row.id !== 'moveFast' && row.id !== 'cancel',
    ),
  );

  private hideTimer: ReturnType<typeof setTimeout> | null = null;
  private fadeTimer: ReturnType<typeof setTimeout> | null = null;
  private closeTimer: ReturnType<typeof setTimeout> | null = null;
  private escapeListening = false;
  private shortcutsListening = false;

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.clearGuideTimers();
      this.stopEscapeWatch();
      this.stopShortcutListeners();
      if (this.closeTimer !== null) {
        clearTimeout(this.closeTimer);
        this.closeTimer = null;
      }
    });
  }

  /** Mesele desenate, cu locurile și invitații lor. */
  protected readonly views = computed<readonly PlanTableView[]>(() => {
    const bySeat = new Map<number, Map<number, SeatingGuest>>();
    for (const guest of this.guests()) {
      const assignment = guest.assignment;
      if (assignment === null) {
        continue;
      }
      const seats = bySeat.get(assignment.tableId) ?? new Map<number, SeatingGuest>();
      seats.set(assignment.seatIndex, guest);
      bySeat.set(assignment.tableId, seats);
    }
    return this.tables().map((table: SeatingTable) => {
      const layout = computeSeatLayout(table.shape as TableShape, table.seats, table.layout);
      const assigned = bySeat.get(table.id);
      return {
        table,
        width: Math.min(150, Math.max(72, 60 + table.seats * 5)),
        aspect: layout.body.aspectRatio,
        seats: layout.seats.map((point, index) => ({
          index,
          x: point.x,
          y: point.y,
          guest: assigned?.get(index) ?? null,
        })),
      };
    });
  });

  /** Poziția afișată pe orizontală, urmând dragul activ. */
  protected left(view: PlanTableView): number {
    const drag: PlanDrag | null = this.drag();
    return drag?.tableId === view.table.id ? drag.x : view.table.posX;
  }

  /** Poziția afișată pe verticală, urmând dragul activ. */
  protected top(view: PlanTableView): number {
    const drag: PlanDrag | null = this.drag();
    return drag?.tableId === view.table.id ? drag.y : view.table.posY;
  }

  /** Ținta de drop a unei mese. */
  protected target(tableId: number): SeatingDropTarget {
    return { kind: 'table_card', tableId };
  }

  /** Eticheta ARIA a unei mese. */
  protected tableAria(view: PlanTableView): string {
    return this.ro.seating.plan.tableAria
      .replace('{NAME}', view.table.name)
      .replace('{SEATED}', String(view.table.seatedCount))
      .replace('{SEATS}', String(view.table.seats));
  }

  /** Inițialele invitatului de pe un loc. */
  protected initials(guest: SeatingGuest): string {
    return seatInitials(guest.displayName, guest.plusOneOf !== null);
  }

  /** Pornește un drag posibil; un clic fără mișcare selectează masa. */
  protected onPointerDown(event: PointerEvent, table: SeatingTable): void {
    if (event.button !== 0) {
      return;
    }
    const host = event.currentTarget as HTMLButtonElement;
    host.setPointerCapture(event.pointerId);
    this.pointer = {
      pointerId: event.pointerId,
      tableId: table.id,
      startX: event.clientX,
      startY: event.clientY,
      originX: table.posX,
      originY: table.posY,
      host,
      duplicate: event.ctrlKey || event.metaKey,
      moved: false,
    };
    this.startEscapeWatch();
  }

  /** Mișcă previzualizarea mesei odată cu pointerul, lipită de ghidaje și limitată la 2..98. */
  protected onPointerMove(event: PointerEvent): void {
    const pointer: PointerDrag | null = this.pointer;
    if (pointer === null || pointer.pointerId !== event.pointerId) {
      return;
    }
    const canvas: HTMLElement | undefined = this.canvas()?.nativeElement;
    if (canvas === undefined) {
      return;
    }
    const rect: DOMRect = canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) {
      return;
    }
    const dx: number = event.clientX - pointer.startX;
    const dy: number = event.clientY - pointer.startY;
    if (!pointer.moved && Math.hypot(dx, dy) < 4) {
      return;
    }
    pointer.moved = true;
    const snap: PlanSnap = snapPlanPosition(
      pointer.originX + (dx / rect.width) * 100,
      pointer.originY + (dy / rect.height) * 100,
      pointer.duplicate ? this.allPlanGuides() : this.planGuides(pointer.tableId),
    );
    if (pointer.duplicate) {
      const view: PlanTableView | undefined = this.views().find(
        (item: PlanTableView) => item.table.id === pointer.tableId,
      );
      this.drag.set(null);
      this.ghost.set(view === undefined ? null : { view, x: snap.x, y: snap.y });
    } else {
      this.drag.set({ tableId: pointer.tableId, x: snap.x, y: snap.y });
    }
    this.showGuides(snap, false);
  }

  /** Salvează poziția după drag sau selectează masa la un clic simplu. */
  protected onPointerUp(event: PointerEvent, table: SeatingTable): void {
    const pointer: PointerDrag | null = this.pointer;
    if (pointer === null || pointer.pointerId !== event.pointerId) {
      return;
    }
    this.pointer = null;
    this.stopEscapeWatch();
    if (pointer.host.hasPointerCapture(event.pointerId)) {
      pointer.host.releasePointerCapture(event.pointerId);
    }
    if (pointer.duplicate) {
      const ghost: PlanGhost | null = this.ghost();
      this.ghost.set(null);
      if (!pointer.moved || ghost === null) {
        this.clearGuides();
        this.selectTable.emit(table.id);
        return;
      }
      this.fadeGuides();
      this.duplicate(table.id, ghost.x, ghost.y);
      return;
    }
    const drag: PlanDrag | null = this.drag();
    this.drag.set(null);
    if (!pointer.moved || drag === null) {
      this.clearGuides();
      this.selectTable.emit(table.id);
      return;
    }
    this.fadeGuides();
    if (drag.x === pointer.originX && drag.y === pointer.originY) {
      return;
    }
    this.persist(table.id, drag.x, drag.y, table.rotation);
  }

  /** Renunță la drag fără salvare. */
  protected onPointerCancel(): void {
    this.cancelDrag();
  }

  /** Mută masa cu tastatura (1%, Shift 5%), duplică (Ctrl/Cmd+D), șterge sau deschide configurarea. */
  protected onKey(event: KeyboardEvent, table: SeatingTable): void {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'd') {
      event.preventDefault();
      this.duplicateNear(table);
      return;
    }
    if (
      (event.key === 'Delete' || event.key === 'Backspace') &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.altKey &&
      !event.shiftKey
    ) {
      if (this.isTypingTarget(event.target) || this.isDialogOpen()) {
        return;
      }
      event.preventDefault();
      this.deleteRequested.emit(table);
      return;
    }
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      this.selectTable.emit(table.id);
      this.configureRequested.emit(table);
      return;
    }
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
    const current: SeatingTable =
      this.store.tables().find((item: SeatingTable) => item.id === table.id) ?? table;
    const snap: PlanSnap = snapPlanPosition(
      current.posX + dx,
      current.posY + dy,
      this.planGuides(table.id),
    );
    if (snap.x === current.posX && snap.y === current.posY) {
      return;
    }
    this.drag.set(null);
    this.persist(table.id, snap.x, snap.y, current.rotation);
    this.showGuides(snap, true);
  }

  /** Axele celorlalte mese, pentru lipirea poziției. */
  private planGuides(activeId: number): PlanGuides {
    const tables: PlanGuideTable[] = this.tables().map((table: SeatingTable) => ({
      id: table.id,
      posX: table.posX,
      posY: table.posY,
    }));
    return collectPlanGuides(tables, activeId);
  }

  /** Axele tuturor meselor, pentru copia care nu are încă un rând propriu. */
  private allPlanGuides(): PlanGuides {
    const tables: PlanGuideTable[] = this.tables().map((table: SeatingTable) => ({
      id: table.id,
      posX: table.posX,
      posY: table.posY,
    }));
    return collectPlanGuides(tables, -1);
  }

  /** Comută panoul cu lista scurtăturilor. */
  protected toggleShortcuts(): void {
    if (this.shortcutsOpen() && !this.shortcutsClosing()) {
      this.closeShortcuts(false);
      return;
    }
    this.openShortcuts();
  }

  /** Închide panoul din butonul propriu și readuce focusul pe butonul „Scurtături”. */
  protected closeFromButton(): void {
    this.closeShortcuts(true);
  }

  /** Așază automat mesele, prin store. */
  protected arrange(): void {
    void this.store.arrangeTables();
  }

  private openShortcuts(): void {
    if (this.closeTimer !== null) {
      clearTimeout(this.closeTimer);
      this.closeTimer = null;
    }
    this.shortcutsClosing.set(false);
    this.shortcutsOpen.set(true);
    if (!this.shortcutsListening) {
      document.addEventListener('keydown', this.onShortcutKey, true);
      document.addEventListener('pointerdown', this.onShortcutOutside, true);
      this.shortcutsListening = true;
    }
  }

  private closeShortcuts(focusButton: boolean): void {
    if (!this.shortcutsOpen() || this.shortcutsClosing() || this.closeTimer !== null) {
      return;
    }
    this.stopShortcutListeners();
    this.shortcutsClosing.set(true);
    this.closeTimer = setTimeout(() => {
      this.closeTimer = null;
      this.shortcutsOpen.set(false);
      this.shortcutsClosing.set(false);
      if (focusButton) {
        this.shortcutsButton()?.nativeElement.focus();
      }
    }, 160);
  }

  private stopShortcutListeners(): void {
    if (!this.shortcutsListening) {
      return;
    }
    document.removeEventListener('keydown', this.onShortcutKey, true);
    document.removeEventListener('pointerdown', this.onShortcutOutside, true);
    this.shortcutsListening = false;
  }

  private readonly onShortcutKey = (event: KeyboardEvent): void => {
    if (event.key !== 'Escape') {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    this.closeShortcuts(true);
  };

  private readonly onShortcutOutside = (event: PointerEvent): void => {
    const target = event.target;
    if (!(target instanceof Node)) {
      return;
    }
    const panel: HTMLElement | undefined = this.shortcutsPanel()?.nativeElement;
    const button: HTMLButtonElement | undefined = this.shortcutsButton()?.nativeElement;
    if (panel?.contains(target) || button?.contains(target)) {
      return;
    }
    this.closeShortcuts(false);
  };

  /** `true` când focusul este într-un câmp editabil. */
  private isTypingTarget(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) {
      return false;
    }
    const tag: string = target.tagName;
    return (
      tag === 'INPUT' ||
      tag === 'TEXTAREA' ||
      tag === 'SELECT' ||
      target.isContentEditable
    );
  }

  /** `true` cât timp un dialog este deschis. */
  private isDialogOpen(): boolean {
    return document.querySelector('.p-dialog, [role="dialog"]') !== null;
  }

  /** Afișează crucea și axele; cu `temporary`, le ascunde singur după 800 ms. */
  private showGuides(snap: PlanSnap, temporary: boolean): void {
    this.clearGuideTimers();
    this.guides.set({ x: snap.x, y: snap.y, snapX: snap.guideX, snapY: snap.guideY });
    this.fading.set(false);
    if (temporary) {
      this.hideTimer = setTimeout(() => this.fadeGuides(), 800);
    }
  }

  /** Estompează ghidajele, apoi le scoate după 300 ms. */
  private fadeGuides(): void {
    this.clearGuideTimers();
    if (this.guides() === null) {
      return;
    }
    this.fading.set(true);
    this.fadeTimer = setTimeout(() => {
      this.guides.set(null);
      this.fading.set(false);
      this.fadeTimer = null;
    }, 300);
  }

  /** Scoate imediat ghidajele. */
  private clearGuides(): void {
    this.clearGuideTimers();
    this.guides.set(null);
    this.fading.set(false);
  }

  private clearGuideTimers(): void {
    if (this.hideTimer !== null) {
      clearTimeout(this.hideTimer);
      this.hideTimer = null;
    }
    if (this.fadeTimer !== null) {
      clearTimeout(this.fadeTimer);
      this.fadeTimer = null;
    }
  }

  /** Renunță la drag și readuce masa la poziția salvată. */
  private cancelDrag(): void {
    const pointer: PointerDrag | null = this.pointer;
    this.pointer = null;
    this.stopEscapeWatch();
    if (pointer !== null && pointer.host.hasPointerCapture(pointer.pointerId)) {
      pointer.host.releasePointerCapture(pointer.pointerId);
    }
    this.drag.set(null);
    this.ghost.set(null);
    this.clearGuides();
  }

  private startEscapeWatch(): void {
    if (this.escapeListening) {
      return;
    }
    document.addEventListener('keydown', this.onEscape, true);
    this.escapeListening = true;
  }

  private stopEscapeWatch(): void {
    if (!this.escapeListening) {
      return;
    }
    document.removeEventListener('keydown', this.onEscape, true);
    this.escapeListening = false;
  }

  private readonly onEscape = (event: KeyboardEvent): void => {
    if (event.key !== 'Escape' || this.pointer === null) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    this.cancelDrag();
  };

  /** Trimite poziția la store și anunță mutarea reușită. */
  private persist(tableId: number, x: number, y: number, rotation: number): void {
    void this.store
      .setTablePosition(tableId, x, y, rotation)
      .then(() => this.moved.emit({ tableId, x, y }), () => undefined);
  }

  /** Duplică masa la +4/+4 procente, în limitele 2..98, și o selectează. */
  private duplicateNear(table: SeatingTable): void {
    const current: SeatingTable =
      this.store.tables().find((item: SeatingTable) => item.id === table.id) ?? table;
    const x: number = Math.min(98, Math.max(2, current.posX + 4));
    const y: number = Math.min(98, Math.max(2, current.posY + 4));
    this.showGuides({ x, y, guideX: null, guideY: null }, true);
    this.duplicate(table.id, x, y);
  }

  /** Creează copia prin store și selectează masa nouă. */
  private duplicate(tableId: number, x: number, y: number): void {
    void this.store.duplicateTable(tableId, x, y).then(
      (id: number | null) => {
        if (id === null) {
          return;
        }
        const created: SeatingTable | undefined = this.store
          .tables()
          .find((item: SeatingTable) => item.id === id);
        this.selectTable.emit(id);
        this.duplicated.emit({ name: created?.name ?? '', x, y });
      },
      () => undefined,
    );
  }
}
