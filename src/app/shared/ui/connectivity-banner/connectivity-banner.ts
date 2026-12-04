import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';

import { ConnectivityError, ConnectivityService } from '../../../core/services/connectivity.service';
import { Dict } from '../../../core/i18n/dict';
import { I18nService } from '../../../core/i18n/i18n.service';

/** Banner global care anunță eșecul conexiunii, cu motiv și reîncercare. */
@Component({
  selector: 'wt-connectivity-banner',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './connectivity-banner.css',
  template: `
    @if (!connectivity.isOnline()) {
      <section class="wt-conn-banner" role="alert">
        <i class="pi pi-wifi wt-conn-banner__icon" aria-hidden="true"></i>
        <span class="wt-conn-banner__text">
          <strong class="wt-conn-banner__title">{{ ro.connectivity.banner.title }}</strong>
          @if (reason(); as reasonText) {
            <span class="wt-conn-banner__reason">{{ reasonText }}</span>
          }
        </span>
        <button
          type="button"
          class="wt-conn-banner__retry"
          [disabled]="testing()"
          (click)="retry()"
        >{{ ro.connectivity.banner.retry }}</button>
      </section>
    }
  `,
})
export class ConnectivityBanner {
  protected readonly connectivity: ConnectivityService = inject(ConnectivityService);
  private readonly i18n: I18nService = inject(I18nService);

  protected get ro(): Dict {
    return this.i18n.dict();
  }

  protected readonly testing = signal<boolean>(false);

  protected readonly reason = computed<string | null>(() => {
    const error: ConnectivityError | null = this.connectivity.lastError();
    if (error === null) {
      return null;
    }
    const dict: Dict = this.ro;
    if (error.code === 'timeout') {
      return dict.connectivity.banner.reason.timeout;
    }
    if (error.code === 'network') {
      return dict.connectivity.banner.reason.network;
    }
    return dict.connectivity.banner.reason.http.replace('{status}', String(error.status ?? ''));
  });

  protected async retry(): Promise<void> {
    this.testing.set(true);
    try {
      await this.connectivity.testNow();
    } finally {
      this.testing.set(false);
    }
  }
}
