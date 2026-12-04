import { Injectable, Signal, inject, signal } from '@angular/core';

import { I18nService } from '../i18n/i18n.service';

/** Opțiunile unei cereri de confirmare. */
export interface ConfirmOptions {
  /** Titlul dialogului; implicit „Confirmare”. */
  readonly title?: string;
  /** Mesajul afișat utilizatorului. */
  readonly message: string;
  /** Eticheta butonului de confirmare; implicit „Da”. */
  readonly okLabel?: string;
  /** Eticheta butonului de anulare; implicit „Nu”. */
  readonly cancelLabel?: string;
  /** Dacă `true`, butonul de confirmare primește stilul de pericol. */
  readonly danger?: boolean;
}

/** Starea curentă a dialogului de confirmare. */
export interface ConfirmState extends ConfirmOptions {
  readonly title: string;
  readonly okLabel: string;
  readonly cancelLabel: string;
}

/**
 * Cere confirmarea utilizatorului printr-un dialog modal.
 * Întoarce o promisiune care se rezolvă cu alegerea făcută.
 */
@Injectable({ providedIn: 'root' })
export class ConfirmService {
  private readonly i18n: I18nService = inject(I18nService);
  private readonly state = signal<ConfirmState | null>(null);
  private resolver: ((value: boolean) => void) | null = null;
  private pendingPromise: Promise<boolean> | null = null;

  /** Starea curentă; `null` când dialogul este închis. */
  readonly current: Signal<ConfirmState | null> = this.state.asReadonly();

  /** Deschide dialogul și întoarce promisiunea alegerii. */
  confirm(options: ConfirmOptions): Promise<boolean> {
    if (this.pendingPromise) {
      return this.pendingPromise;
    }

    this.state.set({
      title: options.title ?? this.i18n.dict().dialog.confirmTitle,
      message: options.message,
      okLabel: options.okLabel ?? this.i18n.dict().dialog.ok,
      cancelLabel: options.cancelLabel ?? this.i18n.dict().dialog.no,
      danger: options.danger === true,
    });
    const promise: Promise<boolean> = new Promise<boolean>(
      (resolve: (value: boolean) => void) => {
        this.resolver = resolve;
      },
    );
    this.pendingPromise = promise;
    return promise;
  }

  /** Închide dialogul cu alegerea utilizatorului. */
  resolve(ok: boolean): void {
    this.state.set(null);
    const resolver: ((value: boolean) => void) | null = this.resolver;
    this.resolver = null;
    this.pendingPromise = null;
    resolver?.(ok);
  }
}