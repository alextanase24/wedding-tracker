import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  afterNextRender,
  inject,
} from '@angular/core';

import { Dict } from '../../core/i18n/dict';
import { I18nService } from '../../core/i18n/i18n.service';
import { DialogConfig, injectDialogConfig, injectDialogRef } from './dialog-ref';

let titleSequence = 0;

/** Antet custom: titlu, descriere opțională și buton X gardat (echivalentul X-ului nativ). */
@Component({
  selector: 'app-dialog-host-header',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 class="p-dialog-title wt-sheet__title" [id]="titleId">{{ config.heading }}</h2>
    @if (config.description) {
      <p class="wt-sheet__message">{{ config.description }}</p>
    }
    <button
      type="button"
      class="wt-sheet__close"
      [attr.aria-label]="ro.dialog.close"
      (click)="close()"
    >
      <i class="pi pi-times" aria-hidden="true"></i>
    </button>
  `,
  styles: `
    :host {
      display: flex;
      flex: 1;
      align-items: center;
      gap: 0.75rem;
      min-width: 0;
    }

    .wt-sheet__title {
      margin: 0;
      font-size: 1.05rem;
      font-weight: 600;
      color: var(--p-text-color);
    }

    .wt-sheet__close {
      margin-left: auto;
      padding: 0.25rem;
      border: 0;
      border-radius: var(--p-border-radius-md);
      background: transparent;
      color: var(--p-text-muted-color);
      cursor: pointer;
      line-height: 1;
    }

    .wt-sheet__close:hover {
      color: var(--p-text-color);
    }
  `,
})
export class DialogHostHeader {
  private readonly i18n: I18nService = inject(I18nService);
  private readonly ref = injectDialogRef<unknown>();
  private readonly host: ElementRef<HTMLElement> = inject(ElementRef);
  private readonly element: HTMLElement = this.host.nativeElement;

  /** Identificatorul titlului, folosit ca etichetă ARIA a dialogului. */
  readonly titleId: string = `wt-dialog-title-${++titleSequence}`;

  /** Configurația dialogului curent (titlu și descriere). */
  protected readonly config: DialogConfig = injectDialogConfig();

  protected get ro(): Dict {
    return this.i18n.dict();
  }

  constructor() {
    // PrimeNG ignoră `ariaLabelledBy` la antetul custom, deci eticheta se leagă explicit.
    afterNextRender(() => {
      this.element.closest('.p-dialog')?.setAttribute('aria-labelledby', this.titleId);
    });
  }

  /** Închide dialogul prin garda de modificări nesalvate. */
  protected close(): void {
    void this.ref.cancel();
  }
}
