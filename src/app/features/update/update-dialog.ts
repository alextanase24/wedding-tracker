import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  afterNextRender,
  inject,
  viewChild,
} from '@angular/core';

import { Dict } from '../../core/i18n/dict';
import { I18nService } from '../../core/i18n/i18n.service';
import { UpdateProgress, UpdateService } from '../../core/services/update.service';

/** Dialogul de instalare a versiunii noi, cu progres și mesaj de eroare. */
@Component({
  selector: 'wt-update-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="wt-update__backdrop">
      <section
        #panel
        class="wt-update"
        role="dialog"
        aria-modal="true"
        aria-labelledby="wt-update-title"
        tabindex="-1"
        (keydown.escape)="dismiss()"
        (keydown)="trapFocus($event)"
      >
        <header class="wt-update__head">
          <span class="wt-update__icon" aria-hidden="true">
            <i class="pi pi-download"></i>
          </span>
          <h2 id="wt-update-title" class="wt-update__title">
            {{ ro.update.dialog.title }}
          </h2>
          @if (updates.available(); as info) {
            <span class="wt-update__chip">v{{ info.version }}</span>
          }
        </header>

        @if (updates.available()?.notes) {
          <p class="wt-update__notes">{{ updates.available()?.notes }}</p>
        }

        @if (updates.installing()) {
          <div
            class="wt-update__progress"
            role="progressbar"
            aria-valuemin="0"
            aria-valuemax="100"
            [attr.aria-valuenow]="percent()"
          >
            <div
              class="wt-update__bar"
              [class.is-indeterminate]="percent() === null"
              [style.width.%]="percent()"
            ></div>
          </div>
          <p class="wt-update__status" role="status" aria-live="polite">{{ progressLabel() }}</p>
        }

        @if (updates.lastError()?.code === 'install') {
          <p class="wt-update__error" role="alert">
            <i class="pi pi-exclamation-circle" aria-hidden="true"></i>
            {{ ro.update.dialog.error }}
          </p>
        }

        <footer class="wt-update__actions">
          <button
            type="button"
            class="wt-button wt-button--ghost"
            [disabled]="updates.installing()"
            (click)="updates.closeDialog()"
          >
            {{ ro.update.dialog.later }}
          </button>
          <button
            type="button"
            class="wt-button wt-button--primary"
            [disabled]="updates.installing()"
            (click)="install()"
          >
            <i
              class="pi"
              [class.pi-download]="!updates.installing()"
              [class.pi-spinner]="updates.installing()"
              [class.pi-spin]="updates.installing()"
              aria-hidden="true"
            ></i>
            {{
              updates.installing() ? ro.update.dialog.installing : ro.update.dialog.install
            }}
          </button>
        </footer>
      </section>
    </div>
  `,
  styles: `
    .wt-update__backdrop {
      position: fixed;
      inset: 0;
      z-index: 1200;
      display: grid;
      place-items: center;
      padding: 1rem;
      background: color-mix(in srgb, #000 55%, transparent);
    }

    .wt-update {
      width: min(30rem, 100%);
      display: grid;
      gap: 0.85rem;
      padding: 1.25rem;
      background: var(--p-content-background);
      color: var(--p-text-color);
      border: 1px solid var(--p-content-border-color);
      border-top: 2px solid var(--wt-accent-chrome);
      border-radius: var(--p-border-radius-lg);
      box-shadow: var(--wt-shadow-soft);
    }

    .wt-update:focus-visible {
      outline: 2px solid var(--p-focus-ring-color);
      outline-offset: 2px;
    }

    .wt-update__head {
      display: flex;
      align-items: center;
      gap: 0.6rem;
    }

    .wt-update__icon {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 1.6rem;
      height: 1.6rem;
      flex: none;
      border-radius: 50%;
      background: color-mix(in srgb, var(--wt-accent-chrome) 22%, transparent);
      color: var(--wt-accent-chrome);
    }

    .wt-update__icon .pi {
      font-size: 0.85rem;
    }

    .wt-update__title {
      margin: 0;
      font-size: 1.05rem;
      font-weight: 600;
    }

    .wt-update__chip {
      flex: none;
      margin-left: auto;
      padding: 0.12rem 0.5rem;
      border-radius: 999px;
      background: color-mix(in srgb, var(--wt-accent-chrome) 20%, transparent);
      color: var(--p-text-color);
      font-size: 0.72rem;
      font-weight: 600;
      letter-spacing: 0.02em;
    }

    .wt-update__notes {
      margin: 0;
      max-height: 7rem;
      overflow: auto;
      white-space: pre-line;
    }

    .wt-update__progress {
      height: 0.5rem;
      overflow: hidden;
      border-radius: 999px;
      background: color-mix(in srgb, var(--p-content-border-color) 80%, transparent);
    }

    .wt-update__bar {
      height: 100%;
      border-radius: inherit;
      background: var(--p-primary-color);
      transition: width 240ms cubic-bezier(0.2, 0.8, 0.2, 1);
    }

    .wt-update__bar.is-indeterminate {
      width: 40%;
      animation: wt-update-slide 1.2s cubic-bezier(0.2, 0.8, 0.2, 1) infinite;
    }

    .wt-update__status,
    .wt-update__error {
      margin: 0;
      font-size: 0.9rem;
    }

    .wt-update__error {
      display: flex;
      align-items: center;
      gap: 0.4rem;
      color: var(--p-red-500);
    }

    .wt-update__error .pi {
      color: var(--p-red-500);
    }

    .wt-update__actions {
      display: flex;
      justify-content: flex-end;
      gap: 0.5rem;
      margin-top: 0.25rem;
    }

    @keyframes wt-update-slide {
      from {
        transform: translateX(-100%);
      }
      to {
        transform: translateX(250%);
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .wt-update__bar,
      .wt-update__bar.is-indeterminate {
        animation: none;
        transition: none;
      }

      .wt-update__bar.is-indeterminate {
        width: 100%;
        opacity: 0.5;
      }
    }
  `,
})
export class UpdateDialog {
  private readonly i18n: I18nService = inject(I18nService);
  protected readonly updates: UpdateService = inject(UpdateService);
  private readonly panel = viewChild<ElementRef<HTMLElement>>('panel');

  constructor() {
    afterNextRender(() => this.panel()?.nativeElement.focus());
  }

  protected get ro(): Dict {
    return this.i18n.dict();
  }

  protected percent(): number | null {
    return this.updates.progress()?.percent ?? null;
  }

  protected progressLabel(): string {
    const progress: UpdateProgress | null = this.updates.progress();
    if (progress === null) return '';
    if (progress.percent !== null) {
      return this.ro.update.dialog.progress.replace('{percent}', String(progress.percent));
    }
    return this.ro.update.dialog.downloading
      .replace('{downloaded}', this.bytes(progress.downloaded))
      .replace('{total}', this.bytes(progress.total));
  }

  protected install(): void {
    void this.updates.install();
  }

  protected dismiss(): void {
    if (!this.updates.installing()) this.updates.closeDialog();
  }

  protected trapFocus(event: Event): void {
    if (!(event instanceof KeyboardEvent)) return;
    if (event.key !== 'Tab') return;

    const panel: HTMLElement | undefined = this.panel()?.nativeElement;
    if (!panel) return;
    const focusable: HTMLElement[] = Array.from(
      panel.querySelectorAll<HTMLElement>(
        'button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
      ),
    );
    if (focusable.length === 0) return;
    const active: Element | null = document.activeElement;
    const index: number = active === null ? -1 : focusable.indexOf(active as HTMLElement);
    const target: HTMLElement | null = event.shiftKey
      ? index <= 0
        ? focusable[focusable.length - 1]
        : null
      : index === -1 || index === focusable.length - 1
        ? focusable[0]
        : null;
    if (target === null) return;
    event.preventDefault();
    target.focus();
  }

  private bytes(value: number | null): string {
    return value === null ? '?' : `${value} B`;
  }
}
