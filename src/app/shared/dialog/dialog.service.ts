import { Injectable, Type, inject } from '@angular/core';
import { DialogService as PrimeDialogService } from 'primeng/dynamicdialog';
import type { DynamicDialogRef } from 'primeng/dynamicdialog';

import { ShortcutService } from '../../core/services/shortcut.service';
import { UnsavedChangesService } from '../../core/services/unsaved-changes.service';
import { DialogHostFooter } from './dialog-host-footer';
import { DialogHostHeader } from './dialog-host-header';
import { DialogConfig, DialogHostConfig, DialogRef } from './dialog-ref';

/** Serviciul imperativ de dialoguri. */
@Injectable({ providedIn: 'root' })
export class DialogService {
  private readonly prime: PrimeDialogService = inject(PrimeDialogService);
  private readonly unsaved: UnsavedChangesService = inject(UnsavedChangesService);
  private readonly shortcuts: ShortcutService = inject(ShortcutService);

  /** Deschide componenta într-un p-dialog și întoarce rezultatul; `null` la anulare sau componentă duplicată. */
  open<T, TData = unknown>(
    component: Type<unknown>,
    config: DialogConfig<TData>,
  ): Promise<T | null> {
    const form: boolean = config.form !== false;
    // PrimeNG refuză duplicatele; verificăm înainte, ca să nu construim un DialogRef aruncat.
    if (config.duplicate !== true && this.isOpen(component)) {
      return Promise.resolve(null);
    }
    const ref = new DialogRef<T>(form, this.unsaved, this.shortcuts);
    const host: DialogHostConfig<TData> = {
      data: config.data,
      dialogConfig: config,
      dialogRef: ref as unknown as DialogRef<unknown>,
      closeOnEscape: false,
      dismissableMask: false,
      closable: false,
      draggable: false,
      resizable: false,
      modal: true,
      focusTrap: true,
      focusOnShow: true,
      appendTo: 'body',
      styleClass: config.styleClass ?? 'wt-sheet',
      duplicate: config.duplicate === true,
      templates: {
        header: DialogHostHeader,
        footer: form ? DialogHostFooter : undefined,
      },
    };
    const dynRef: DynamicDialogRef | null = this.prime.open(component, host);
    if (!dynRef) {
      return Promise.resolve(null);
    }
    // Instanța reală e disponibilă abia după montare, uneori înainte de abonare.
    ref.bind(dynRef, () => this.prime.getInstance(dynRef)?.componentRef?.instance ?? null);
    return ref.result;
  }

  /** `true` când componenta e deja montată într-un dialog deschis. */
  private isOpen(component: Type<unknown>): boolean {
    for (const entry of this.prime.dialogComponentRefMap.values()) {
      if (entry.instance.childComponentType === component) {
        return true;
      }
    }
    return false;
  }
}
