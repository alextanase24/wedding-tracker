import { DestroyRef, Directive, ElementRef, inject, input, output } from '@angular/core';

import { SeatingDropTarget } from '../../shared/util/seating-drop.util';

/** Tipul MIME care marchează un invitat tras. */
const DRAG_TYPE = 'application/x-seating-guest';

/** Tipul MIME care marchează un loc tras pentru repoziționare. */
const SEAT_DRAG_TYPE = 'application/x-seating-seat';

/** Indexul locului tras curent; payload-ul nu e citibil pe `dragover` în unele browsere. */
let draggedSeatIndex: number | null = null;

/** Sursa unui drag: un rând de invitat, un loc ocupat sau un loc de repoziționat. */
@Directive({
  selector: '[wtDragGuest]',
  host: {
    '[attr.draggable]': 'draggable()',
    '(dragstart)': 'onDragStart($event)',
    '(dragend)': 'onDragEnd()',
  },
})
export class DragGuest {
  /** Identificatorul invitatului tras; `null` pentru un loc liber. */
  readonly guestId = input<number | null>(null);

  /** `true` pentru un loc tras liber, cu indexul lui; `null` pentru un invitat. */
  readonly seatIndex = input<number | null>(null);

  protected readonly host: ElementRef<HTMLElement> = inject(ElementRef);

  /** `true` doar când există un invitat sau un loc de tras. */
  protected draggable(): boolean {
    return this.guestId() !== null || this.seatIndex() !== null;
  }

  /** Pornește dragul, încarcă payload-ul și imaginea cu inițiale. */
  onDragStart(event: DragEvent): void {
    const data: DataTransfer | null = event.dataTransfer;
    if (data === null) {
      event.preventDefault();
      return;
    }
    const seat: number | null = this.seatIndex();
    if (seat !== null) {
      draggedSeatIndex = seat;
      data.effectAllowed = 'move';
      data.setData(SEAT_DRAG_TYPE, JSON.stringify({ seatIndex: seat }));
      data.setData('text/plain', String(seat));
      this.setDragImage(data, '');
      this.host.nativeElement.classList.add('is-dragging');
      return;
    }
    const id: number | null = this.guestId();
    if (id === null) {
      event.preventDefault();
      return;
    }
    data.effectAllowed = 'move';
    data.setData(DRAG_TYPE, JSON.stringify({ guestId: id }));
    data.setData('text/plain', String(id));
    this.setDragImage(data, this.initials());
    this.host.nativeElement.classList.add('is-dragging');
  }

  /** Curăță starea de drag la terminare. */
  onDragEnd(): void {
    draggedSeatIndex = null;
    this.host.nativeElement.classList.remove('is-dragging');
  }

  /** Inițialele elementului gazdă, pentru imaginea de drag. */
  private initials(): string {
    const source: HTMLElement = this.host.nativeElement;
    return source.querySelector('.wt-avatar, .wt-seat__initials')?.textContent?.trim() ?? '';
  }

  /** Construiește imaginea de drag din textul dat. */
  private setDragImage(data: DataTransfer, text: string): void {
    const ghost: HTMLSpanElement = document.createElement('span');
    ghost.className = 'wt-drag-ghost';
    ghost.textContent = text;
    document.body.appendChild(ghost);
    data.setDragImage(ghost, 20, 20);
    setTimeout(() => ghost.remove(), 0);
  }
}

/** Ținta unui drop: un loc, un card de masă, panoul invitaților sau scena mesei. */
@Directive({
  selector: '[wtDropTarget]',
  host: {
    '(dragover)': 'onDragOver($event)',
    '(dragleave)': 'onDragLeave($event)',
    '(drop)': 'onDrop($event)',
    '(dragend)': 'onDragEnd()',
  },
})
export class DropTarget {
  /** Ținta rezolvată pentru acest element. */
  readonly target = input.required<SeatingDropTarget>();

  /** Emis cu identificatorul invitatului la un drop valid. */
  readonly guestDropped = output<number>();

  /** Emis cu indexul locului la un drop de repoziționare; al doilea argument e poziția procentuală. */
  readonly seatMoved = output<{ seatIndex: number; x: number; y: number }>();

  /** Previzualizarea locului tras, cu poziția procentuală din container. */
  readonly seatOver = output<{ seatIndex: number; x: number; y: number }>();

  /** Emis când locul tras părăsește ținta sau dropul se încheie. */
  readonly seatLeave = output<void>();

  private readonly host: ElementRef<HTMLElement> = inject(ElementRef);
  private frame: number | null = null;
  private pendingSeatOver: { seatIndex: number; x: number; y: number } | null = null;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.cancelSeatOver());
  }

  /** Anulează `dragover` doar pentru un drag de invitat sau de loc. */
  onDragOver(event: DragEvent): void {
    const data: DataTransfer | null = event.dataTransfer;
    if (data === null || !this.isSeatingDrag(data)) {
      return;
    }
    event.preventDefault();
    data.dropEffect = 'move';
    this.host.nativeElement.classList.add('is-drop-target');
    if (draggedSeatIndex !== null && Array.from(data.types).includes(SEAT_DRAG_TYPE)) {
      this.queueSeatOver(event, draggedSeatIndex);
    }
  }

  /** Scoate evidențierea când pointerul părăsește ținta. */
  onDragLeave(event: DragEvent): void {
    const next: EventTarget | null = event.relatedTarget;
    if (next instanceof Node && this.host.nativeElement.contains(next)) {
      return;
    }
    this.host.nativeElement.classList.remove('is-drop-target');
    this.cancelSeatOver();
    this.seatLeave.emit();
  }

  /** Curăță previzualizarea la terminarea dragului. */
  onDragEnd(): void {
    this.cancelSeatOver();
    this.seatLeave.emit();
  }

  /** Citește payload-ul și emite; dropurile invalide nu fac nimic. */
  onDrop(event: DragEvent): void {
    const data: DataTransfer | null = event.dataTransfer;
    this.host.nativeElement.classList.remove('is-drop-target');
    if (data === null) {
      return;
    }
    if (Array.from(data.types).includes(SEAT_DRAG_TYPE)) {
      const raw: string = data.getData(SEAT_DRAG_TYPE);
      if (raw.length === 0) {
        return;
      }
      event.preventDefault();
      const payload: { seatIndex?: unknown } = JSON.parse(raw) as { seatIndex?: unknown };
      const index: number = Number(payload.seatIndex);
      if (Number.isFinite(index)) {
        this.cancelSeatOver();
        this.seatLeave.emit();
        this.seatMoved.emit({ seatIndex: index, ...this.dropPercent(event) });
      }
      return;
    }
    if (!Array.from(data.types).includes(DRAG_TYPE)) {
      return;
    }
    event.preventDefault();
    const raw: string = data.getData(DRAG_TYPE);
    if (raw.length === 0) {
      return;
    }
    const payload: { guestId?: unknown } = JSON.parse(raw) as { guestId?: unknown };
    const guestId: number = Number(payload.guestId);
    if (Number.isFinite(guestId)) {
      this.guestDropped.emit(guestId);
    }
  }

  /** `true` pentru orice drag de așezare (invitat sau loc). */
  private isSeatingDrag(data: DataTransfer): boolean {
    return Array.from(data.types).some(
      (type: string) => type === DRAG_TYPE || type === SEAT_DRAG_TYPE,
    );
  }

  /** Programează o singură emisie de previzualizare pe cadru. */
  private queueSeatOver(event: DragEvent, seatIndex: number): void {
    this.pendingSeatOver = { seatIndex, ...this.dropPercent(event) };
    if (this.frame !== null) {
      return;
    }
    this.frame = requestAnimationFrame(() => {
      this.frame = null;
      const pending: { seatIndex: number; x: number; y: number } | null = this.pendingSeatOver;
      this.pendingSeatOver = null;
      if (pending !== null) {
        this.seatOver.emit(pending);
      }
    });
  }

  /** Anulează emisia programată de previzualizare. */
  private cancelSeatOver(): void {
    if (this.frame !== null) {
      cancelAnimationFrame(this.frame);
      this.frame = null;
    }
    this.pendingSeatOver = null;
  }

  /** Poziția procentuală a pointerului în elementul gazdă, oprită la 0..100. */
  private dropPercent(event: DragEvent): { x: number; y: number } {
    const rect: DOMRect = this.host.nativeElement.getBoundingClientRect();
    const x: number = rect.width === 0 ? 0 : ((event.clientX - rect.left) / rect.width) * 100;
    const y: number = rect.height === 0 ? 0 : ((event.clientY - rect.top) / rect.height) * 100;
    return { x: this.clamp(x), y: this.clamp(y) };
  }

  /** Încadrează un procent în intervalul 0..100. */
  private clamp(value: number): number {
    if (!Number.isFinite(value)) {
      return 0;
    }
    return Math.min(100, Math.max(0, value));
  }
}