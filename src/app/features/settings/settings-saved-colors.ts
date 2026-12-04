import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { TooltipModule } from 'primeng/tooltip';

import { Dict } from '../../core/i18n/dict';
import { I18nService } from '../../core/i18n/i18n.service';
import { SavedColor } from '../../core/services/saved-colors.service';

/** Lista de culori salvate a unui rol de accent: mostre, eliminare și adăugare. */
@Component({
  selector: 'app-settings-saved-colors',
  imports: [TooltipModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    :host {
      display: block;
      width: 100%;
    }
    .wt-saved {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 0.6rem;
      margin-top: 0.7rem;
      width: 100%;
    }
    .wt-saved__head {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: 0.75rem;
    }
    .wt-saved__label {
      font-size: 0.75rem;
      font-weight: 650;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: var(--p-text-muted-color);
    }
    .wt-saved__limit {
      font-size: 0.8rem;
      color: var(--p-text-muted-color);
    }
    .wt-saved__list {
      display: flex;
      flex-wrap: wrap;
      align-items: flex-start;
      gap: 0.9rem;
    }
    .wt-saved__chip {
      position: relative;
      display: inline-flex;
    }
    .wt-swatch--saved {
      width: 1.85rem;
      height: 1.85rem;
    }
    .wt-swatch--saved:focus-visible {
      outline: 2px solid var(--p-primary-color);
      outline-offset: 2px;
    }
    .wt-saved__remove {
      position: absolute;
      top: -0.5rem;
      right: -0.5rem;
      width: 1.5rem;
      height: 1.5rem;
      display: grid;
      place-items: center;
      padding: 0;
      border: 0;
      border-radius: 50%;
      background: var(--p-content-background);
      color: var(--p-text-muted-color);
      cursor: pointer;
      box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.15), 0 1px 3px rgba(0, 0, 0, 0.18);
      transition: color 140ms ease, transform 140ms ease;
    }
    .wt-saved__remove i {
      font-size: 0.6rem;
    }
    .wt-saved__remove:hover {
      color: var(--p-red-500, #ef4444);
      transform: scale(1.1);
    }
    .wt-saved__remove:focus-visible {
      outline: 2px solid var(--p-primary-color);
      outline-offset: 1px;
    }
    .wt-saved__empty {
      margin: 0;
      font-size: 0.85rem;
      color: var(--p-text-muted-color);
    }
  `,
  template: `
    <div class="wt-saved">
      <div class="wt-saved__head">
        <span class="wt-saved__label">{{ ro.settings.theme.savedColors }}</span>
        @if (isFull()) {
          <span class="wt-saved__limit">{{ ro.settings.theme.savedColorsLimit }}</span>
        }
      </div>
      @if (colors().length > 0) {
        <div class="wt-saved__list" role="group" [attr.aria-label]="ro.settings.theme.savedColors">
          @for (color of colors(); track color.value) {
            <span class="wt-saved__chip">
              <button
                type="button"
                class="wt-swatch wt-swatch--saved"
                [class.is-active]="activeValue() === color.value"
                [attr.aria-pressed]="activeValue() === color.value"
                [attr.aria-label]="color.name"
                [pTooltip]="color.name"
                tooltipPosition="bottom"
                [style.background]="color.value"
                (click)="preview.emit(color.value)"
              ></button>
              <button
                type="button"
                class="wt-saved__remove"
                [attr.aria-label]="removeLabel(color.name)"
                (click)="remove.emit(color.value)"
              >
                <i class="pi pi-times" aria-hidden="true"></i>
              </button>
            </span>
          }
        </div>
      } @else {
        <p class="wt-saved__empty">{{ ro.settings.theme.savedColorsEmpty }}</p>
      }
      <button
        type="button"
        class="wt-button wt-button--ghost wt-saved__add"
        [disabled]="isFull()"
        (click)="addRequest.emit()"
      >
        <i class="pi pi-plus" aria-hidden="true"></i>
        {{ ro.settings.theme.saveColor }}
      </button>
    </div>
  `,
})
export class SettingsSavedColors {
  private readonly i18n: I18nService = inject(I18nService);

  protected get ro(): Dict {
    return this.i18n.dict();
  }

  /** Culorile salvate ale rolului afișat. */
  readonly colors = input.required<readonly SavedColor[]>();

  /** Lista este plină, deci adăugarea este blocată. */
  readonly isFull = input<boolean>(false);

  /** Valoarea accentului curent, pentru marcarea mostrei active. */
  readonly activeValue = input<string>('');

  /** Previzualizează culoarea aleasă. */
  readonly preview = output<string>();

  /** Cere eliminarea culorii date. */
  readonly remove = output<string>();

  /** Cere deschiderea foii de salvare a culorii curente. */
  readonly addRequest = output<void>();

  /** Eticheta ARIA a butonului de eliminare, cu numele culorii. */
  protected removeLabel(name: string): string {
    return this.ro.settings.theme.removeColor.replace('{name}', name);
  }
}
