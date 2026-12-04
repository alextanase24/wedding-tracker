import { CdkDragDrop, CdkDropList } from '@angular/cdk/drag-drop';
import {
  DebugElement,
  Directive,
  ElementRef,
  getDebugNode,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { By } from '@angular/platform-browser';
import { Tooltip } from 'primeng/tooltip';

/** Mutarea unui element într-o listă reordonabilă. */
export interface DragReorderEvent {
  /** Identificatorul elementului mutat. */
  readonly id: number;
  /** Indicele dinaintea mutării. */
  readonly fromIndex: number;
  /** Indicele de după mutare. */
  readonly toIndex: number;
  /** Identificatorii în ordinea nouă. */
  readonly orderedIds: readonly number[];
}

/**
 * Reordonare comună pentru liste `cdkDrag`: conectează `cdkDropList`, mută cu
 * Alt+Săgeată pe elementul focalizat, anunță poziția și readuce focusul.
 */
@Directive({
  selector: '[wtDragReorder]',
  exportAs: 'wtDragReorder',
  hostDirectives: [CdkDropList],
  host: { '(keydown)': 'onKeydown($event)' },
})
export class DragReorder {
  /** Identificatorii în ordinea curentă, baza calculului mutării. */
  readonly ids = input<readonly number[]>([]);

  /** Atributul care poartă identificatorul pe elementul mutat. */
  readonly itemIdAttr = input<string>('data-item-id');

  /** Șablonul anunțului, cu `{N}` pentru poziție și `{M}` pentru total. */
  readonly announceTemplate = input<string>('');

  /** Textul anunțat, citit de regiunea live a paginii. */
  readonly announcement = signal<string>('');

  /** Emis după o mutare, cu ordinea nouă completă. */
  readonly itemMoved = output<DragReorderEvent>();

  private readonly host: ElementRef<HTMLElement> = inject(ElementRef);

  constructor() {
    inject(CdkDropList)
      .dropped.pipe(takeUntilDestroyed())
      .subscribe((event: CdkDragDrop<number>) => this.onDrop(event));
  }

  /** Ascunde tooltipurile listei, lăsate active de mutarea DOM-ului. */
  private hideTooltips(): void {
    const debug: DebugElement | null = getDebugNode(this.host.nativeElement) as DebugElement | null;
    debug?.queryAll(By.directive(Tooltip)).forEach((node: DebugElement) => {
      node.injector.get(Tooltip).deactivate();
    });
    document.querySelectorAll('.p-tooltip').forEach((tip: Element) => tip.remove());
  }

  /** Mută elementul de la indicele dat la celălalt și emite rezultatul. */
  private onDrop(event: CdkDragDrop<number>): void {
    if (event.previousIndex === event.currentIndex) {
      return;
    }
    const ids: number[] = [...this.ids()];
    const [moved] = ids.splice(event.previousIndex, 1);
    ids.splice(event.currentIndex, 0, moved);
    this.emitMove(moved, event.previousIndex, event.currentIndex, ids);
  }

  /** Tratează Alt+Săgeată pe elementul focalizat din listă. */
  onKeydown(event: KeyboardEvent): void {
    if (!event.altKey || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')) {
      return;
    }
    const target: EventTarget | null = event.target;
    if (!(target instanceof HTMLElement)) {
      return;
    }
    const item: HTMLElement | null = target.closest(`[${this.itemIdAttr()}]`);
    if (item === null) {
      return;
    }
    event.preventDefault();
    const id: number = Number(item.getAttribute(this.itemIdAttr()));
    const ids: number[] = [...this.ids()];
    const from: number = ids.indexOf(id);
    const to: number = from + (event.key === 'ArrowUp' ? -1 : 1);
    if (from < 0 || to < 0 || to >= ids.length) {
      return;
    }
    const [moved] = ids.splice(from, 1);
    ids.splice(to, 0, moved);
    this.emitMove(moved, from, to, ids);
  }

  /** Anunță mutarea, emite ordinea nouă și readuce focusul pe element. */
  private emitMove(
    id: number,
    fromIndex: number,
    toIndex: number,
    orderedIds: readonly number[],
  ): void {
    this.itemMoved.emit({ id, fromIndex, toIndex, orderedIds });
    this.announcement.set(
      this.announceTemplate()
        .replace('{N}', String(toIndex + 1))
        .replace('{M}', String(orderedIds.length)),
    );
    setTimeout(() => this.hideTooltips(), 0);
  }
}