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
import { MenuItem } from 'primeng/api';
import { Menu } from 'primeng/menu';
import { Skeleton } from 'primeng/skeleton';

import { appErrorMessage } from '../../core/app-error';
import { Dict } from '../../core/i18n/dict';
import { I18nService } from '../../core/i18n/i18n.service';
import { MenuGroup, MenuRow, MenuSection, MenuStore } from '../../core/menu.store';
import { Event, MenuItem as MenuItemModel } from '../../core/models';
import { EventContextService } from '../../core/services/event-context.service';
import { ShortcutService } from '../../core/services/shortcut.service';
import { ToastService } from '../../core/services/toast.service';
import { DialogService } from '../../shared/dialog/dialog.service';
import { DragReorder } from '../../shared/ui/drag-reorder/drag-reorder';
import { DragReorderEvent } from '../../shared/ui/drag-reorder/drag-reorder';
import { EventSelect, formatEventDate } from '../../shared/ui/event-select/event-select';
import { MenuDialog, MenuDialogData, MenuFormValue } from './menu-dialog/menu-dialog';

/** Pagina Meniu: preparate și băuturi pe tipuri, cu sumar de costuri. */
@Component({
  selector: 'app-menu',
  imports: [DragReorder, FormsModule, Menu, Skeleton, EventSelect],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './menu.html',
  styleUrl: './menu.css',
})
export class MenuPage {
  private readonly i18n: I18nService = inject(I18nService);

  protected get ro(): Dict {
    return this.i18n.dict();
  }

  protected readonly store: MenuStore = inject(MenuStore);
  protected readonly eventContext: EventContextService = inject(EventContextService);
  protected readonly shortcuts: ShortcutService = inject(ShortcutService);
  private readonly toast: ToastService = inject(ToastService);
  private readonly dialogs: DialogService = inject(DialogService);
  private readonly host: ElementRef<HTMLElement> = inject(ElementRef);
  private readonly injector: Injector = inject(Injector);
  private readonly menu = viewChild<Menu>('menu');

  /** Meniul contextual al rândului (editare, ștergere). */
  protected readonly rowMenu = model<MenuItem[]>([]);

  /** Evenimentul selectat, din lista încărcată. */
  protected readonly selectedEvent = computed<Event | null>(() => {
    const id: number | null = this.eventContext.selectedId();
    return this.eventContext.events().find((event: Event) => event.id === id) ?? null;
  });

  /** Eticheta bazei de calcul, în limba activă. */
  protected readonly basisLabel = computed<string>(() =>
    this.store.basis() === 'confirmed' ? this.ro.menu.basisConfirmed : this.ro.menu.basisNotDeclined,
  );

  /** Combinația afișată pentru crearea rapidă (mod+N). */
  protected readonly newKeyshortcuts = computed<string>(() =>
    this.shortcuts.ariaKeyshortcuts({ key: 'n', mod: true }),
  );

  constructor() {
    // Reîncarcă meniul când se schimbă evenimentul selectat.
    effect(() => {
      this.eventContext.selectedId();
      untracked(() => void this.store.load());
    });
    const off: () => void = this.shortcuts.register({ key: 'n', mod: true }, () =>
      this.openCreate(),
    );
    inject(DestroyRef).onDestroy(off);
  }

  /** Deschide foaia de creare a unui element. */
  protected openCreate(): void {
    const data: MenuDialogData = { item: null, defaultSection: this.store.section() };
    void this.dialogs.open<MenuFormValue>(MenuDialog, {
      heading: this.ro.menu.createTitle,
      data,
    });
  }

  /** Deschide foaia de editare pentru un element. */
  protected openEdit(item: MenuItemModel): void {
    void this.dialogs.open<MenuFormValue>(MenuDialog, {
      heading: this.ro.menu.editTitle,
      data: { item },
    });
  }

  /** Șterge un element; store-ul oferă anularea care îl restaurează. */
  protected deleteItem(item: MenuItemModel): void {
    void this.store.remove(item.id).catch((cause: unknown) => {
      this.toast.error(appErrorMessage(cause, this.ro));
    });
  }

  /** Deschide meniul contextual al rândului. */
  protected openRowMenu(event: MouseEvent, item: MenuItemModel): void {
    this.rowMenu.set([
      {
        label: this.ro.menu.editButton,
        icon: 'pi pi-pencil',
        command: () => this.openEdit(item),
      },
      {
        label: this.ro.menu.deleteButton,
        icon: 'pi pi-trash',
        command: () => this.deleteItem(item),
      },
    ]);
    this.menu()?.toggle(event);
  }

  /** Schimbă baza de calcul a sumarului. */
  protected onBasis(value: 'confirmed' | 'not_declined'): void {
    void this.store.setBasis(value).catch((cause: unknown) => {
      this.toast.error(appErrorMessage(cause, this.ro));
    });
  }

  /** Schimbă secțiunea afișată. */
  protected onSection(value: MenuSection): void {
    void this.store.setSection(value).catch((cause: unknown) => {
      this.toast.error(appErrorMessage(cause, this.ro));
    });
  }

  /** Aplică alegerea din selectorul evenimentului din starea goală. */
  protected onPick(id: number | null): void {
    if (id !== null) {
      this.eventContext.select(id);
    }
  }

  /** Mută elementul în sus sau în jos. */
  protected moveUp(item: MenuItemModel): void {
    void this.store.moveUp(item.id).catch((cause: unknown) => {
      this.toast.error(appErrorMessage(cause, this.ro));
    });
  }

  /** Mută elementul în jos. */
  protected moveDown(item: MenuItemModel): void {
    void this.store.moveDown(item.id).catch((cause: unknown) => {
      this.toast.error(appErrorMessage(cause, this.ro));
    });
  }

  /** Reordonează prin glisare sau Alt+Săgeată, reinserând în secțiunea curentă. */
  protected async onItemMoved(event: DragReorderEvent): Promise<void> {
    this.scheduleFocus(event.id);
    await this.store.reorderOptimistic(event.orderedIds);
    this.scheduleFocus(event.id);
  }

  /** Eticheta destinației, goală pentru „toți”. */
  protected appliesLabel(row: MenuRow): string {
    if (row.item.appliesTo === 'adults') {
      return this.ro.menu.appliesAdults;
    }
    if (row.item.appliesTo === 'children') {
      return this.ro.menu.appliesChildren;
    }
    return '';
  }

  /** Textul cantității pe persoană, cu unitatea când există. */
  protected qtyText(row: MenuRow): string {
    if (row.qtyText === '') {
      return '';
    }
    const unit: string | null = row.item.unit;
    return unit === null || unit.trim() === ''
      ? row.qtyText
      : `${row.qtyText} ${unit.trim()}`;
  }

  /** Eticheta grupului; secțiunea pentru elementele fără tip. */
  protected groupName(group: MenuGroup): string {
    return group.name === '' ? this.ro.menu.ungrouped : group.name;
  }

  /** Data evenimentului afișată, cu „~” când este doar estimată. */
  protected eventDateText(event: Event): string {
    if (!event.date) {
      return '';
    }
    return formatEventDate(event.date, event.isEstimated);
  }

  /** Refocalizează cardul mutat, căci lista se reface la reordonare. */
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