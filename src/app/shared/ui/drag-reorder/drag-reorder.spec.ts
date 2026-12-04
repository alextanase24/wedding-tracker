import { CdkDragDrop, CdkDropList, DragDropModule } from '@angular/cdk/drag-drop';
import { Component, DebugElement } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { Tooltip, TooltipModule } from 'primeng/tooltip';

import { DragReorder, DragReorderEvent } from './drag-reorder';

/** Pagină gazdă pentru testarea directivei. */
@Component({
  imports: [DragDropModule, DragReorder, TooltipModule],
  template: `
    <p aria-live="polite">{{ drag.announcement() }}</p>
    <ul
      #drag="wtDragReorder"
      wtDragReorder
      [ids]="ids"
      [announceTemplate]="template"
      (itemMoved)="onMoved($event)"
    >
      @for (id of ids; track id) {
        <li cdkDrag tabindex="0" [attr.data-item-id]="id">
          <button type="button" cdkDragHandle [pTooltip]="'glisează'">glisează</button>
          {{ id }}
        </li>
      }
    </ul>
  `,
})
class Host {
  ids: readonly number[] = [1, 2, 3];
  template = 'Mutat pe poziția {N} din {M}';
  events: DragReorderEvent[] = [];

  onMoved(event: DragReorderEvent): void {
    this.events.push(event);
  }
}

/** Configurează TestBed-ul și întoarce fixture-ul paginii gazdă. */
async function setup(): Promise<ComponentFixture<Host>> {
  await TestBed.configureTestingModule({ imports: [Host] }).compileComponents();
  const fixture: ComponentFixture<Host> = TestBed.createComponent(Host);
  fixture.detectChanges();
  return fixture;
}

/** Tooltipul directivei de pe mânerul rândului dat. */
function tipIn(fixture: ComponentFixture<Host>, id: number): Tooltip {
  const row: DebugElement = fixture.debugElement.query(By.css(`[data-item-id="${id}"]`));
  return row.query(By.directive(Tooltip)).injector.get(Tooltip);
}

/** Pornește tooltipul mânerului rândului dat, ca la intrarea cursorului. */
function hover(fixture: ComponentFixture<Host>, id: number): void {
  const row: HTMLElement = fixture.nativeElement.querySelector(`[data-item-id="${id}"]`);
  const handle: HTMLElement | null = row.querySelector('[cdkDragHandle]');
  handle?.dispatchEvent(
    new MouseEvent('mouseenter', { bubbles: false, relatedTarget: handle }),
  );
}

/** Numărul elementelor de tooltip atașate corpului. */
function tipCount(): number {
  return document.querySelectorAll('.p-tooltip').length;
}

/** Așteaptă un macrotask, pentru setTimeout-ul directivei. */
function tick(): Promise<void> {
  return new Promise<void>((resolve) => setTimeout(resolve, 0));
}

describe('DragReorder', () => {
  it('mută cu Alt+Săgeată și emite ordinea nouă', async () => {
    const fixture: ComponentFixture<Host> = await setup();
    const host: Host = fixture.componentInstance;
    const first: HTMLElement = fixture.nativeElement.querySelector('[data-item-id="1"]');

    first.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true, bubbles: true }),
    );
    fixture.detectChanges();

    expect(host.events).toHaveLength(1);
    expect(host.events[0]).toEqual({
      id: 1,
      fromIndex: 0,
      toIndex: 1,
      orderedIds: [2, 1, 3],
    });
    const live: HTMLElement = fixture.nativeElement.querySelector('[aria-live="polite"]');
    expect(live.textContent).toBe('Mutat pe poziția 2 din 3');
  });

  it('emite aceeași formă la mutarea prin glisare', async () => {
    const fixture: ComponentFixture<Host> = await setup();
    const host: Host = fixture.componentInstance;
    const directive: DragReorder = fixture.debugElement
      .query(By.directive(DragReorder))
      .injector.get(DragReorder);
    const list: CdkDropList = fixture.debugElement
      .query(By.directive(DragReorder))
      .injector.get(CdkDropList);

    list.dropped.emit({ previousIndex: 0, currentIndex: 2 } as unknown as CdkDragDrop<number>);
    await tick();

    expect(host.events).toHaveLength(1);
    expect(host.events[0]).toEqual({
      id: 1,
      fromIndex: 0,
      toIndex: 2,
      orderedIds: [2, 3, 1],
    });
    expect(directive.announcement()).toBe('Mutat pe poziția 3 din 3');
  });

  it('nu mută la capetele listei', async () => {
    const fixture: ComponentFixture<Host> = await setup();
    const host: Host = fixture.componentInstance;
    const first: HTMLElement = fixture.nativeElement.querySelector('[data-item-id="1"]');

    first.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowUp', altKey: true, bubbles: true }),
    );

    expect(host.events).toHaveLength(0);
  });

  it('ascunde tooltipul la mutarea cu Alt+Săgeată', async () => {
    const fixture: ComponentFixture<Host> = await setup();
    const first: HTMLElement = fixture.nativeElement.querySelector('[data-item-id="1"]');

    hover(fixture, 1);
    expect(tipIn(fixture, 1).active).toBe(true);
    expect(tipCount()).toBe(1);

    first.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true, bubbles: true }),
    );
    await tick();
    fixture.detectChanges();

    expect(tipIn(fixture, 1).active).toBe(false);
    expect(tipCount()).toBe(0);
  });

  it('ascunde tooltipul la mutarea prin glisare', async () => {
    const fixture: ComponentFixture<Host> = await setup();
    const list: CdkDropList = fixture.debugElement
      .query(By.directive(DragReorder))
      .injector.get(CdkDropList);

    hover(fixture, 1);
    expect(tipIn(fixture, 1).active).toBe(true);
    expect(tipCount()).toBe(1);

    list.dropped.emit({ previousIndex: 0, currentIndex: 2 } as unknown as CdkDragDrop<number>);
    await tick();
    fixture.detectChanges();
    await tick();
    fixture.detectChanges();

    expect(tipIn(fixture, 1).active).toBe(false);
    expect(tipCount()).toBe(0);
  });
});