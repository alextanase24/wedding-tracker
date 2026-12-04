import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Tag } from 'primeng/tag';

import { Breadcrumb } from '../../shared/ui/breadcrumb/breadcrumb';
import { APP_VERSION } from '../../core/app-version';
import { BUILD_TIME_TOKEN } from '../../core/build-info';
import { Dict } from '../../core/i18n/dict';
import { I18nService } from '../../core/i18n/i18n.service';
import { ConnectivityError, ConnectivityService } from '../../core/services/connectivity.service';
import { ToastService } from '../../core/services/toast.service';
import { UpdateError, UpdateService } from '../../core/services/update.service';

/** Sub-pagina de conexiune: stare, motiv de eșec, versiuni și test manual. */
@Component({
  selector: 'app-settings-connection',
  imports: [Breadcrumb, Tag],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="wt-module wt-settings wt-settings-enter">
      <app-breadcrumb [currentLabel]="ro.settings.connection.title" />

      <div class="wt-settings__section">
        <h2 class="wt-settings__heading">{{ ro.settings.connection.statusLabel }}</h2>
        <div class="wt-field">
          <div class="wt-field__head">
            <span class="wt-field__label">{{ ro.settings.connection.statusLabel }}</span>
            <span class="wt-field__value">
              <p-tag [value]="statusLabel()" [severity]="statusSeverity()"></p-tag>
            </span>
          </div>
        </div>
        <div class="wt-field">
          <div class="wt-field__head">
            <span class="wt-field__label">{{ ro.settings.connection.lastCheck }}</span>
            <span class="wt-field__value">{{ stamp(connectivity.lastCheckAt()) }}</span>
          </div>
        </div>
        <div class="wt-field">
          <div class="wt-field__head">
            <span class="wt-field__label">{{ ro.settings.connection.lastSuccess }}</span>
            <span class="wt-field__value">{{ stamp(connectivity.lastSuccessAt()) }}</span>
          </div>
        </div>
        <div class="wt-field">
          <div class="wt-field__head">
            <span class="wt-field__label">{{ ro.settings.connection.lastError }}</span>
            <span class="wt-field__value">{{ errorLabel() }}</span>
          </div>
        </div>
        <div class="wt-settings__actions">
          <button
            type="button"
            class="wt-button wt-button--primary"
            [disabled]="testing()"
            (click)="runTest()"
          >
            <i class="pi pi-refresh" [class.pi-spin]="testing()" aria-hidden="true"></i>
            {{ testing() ? ro.settings.connection.testing : ro.settings.connection.testButton }}
          </button>
        </div>
      </div>

      <div class="wt-settings__section">
        <h2 class="wt-settings__heading">{{ ro.settings.connection.appVersion }}</h2>
        <div class="wt-field">
          <div class="wt-field__head">
            <span class="wt-field__label">{{ ro.settings.connection.appVersion }}</span>
            <span class="wt-field__value">{{ APP_VERSION }}</span>
          </div>
        </div>
        <div class="wt-field">
          <div class="wt-field__head">
            <span class="wt-field__label">{{ ro.settings.connection.buildDate }}</span>
            <span class="wt-field__value">{{ buildStamp() }}</span>
          </div>
        </div>
        <div class="wt-field">
          <div class="wt-field__head">
            <span class="wt-field__label">{{ ro.settings.connection.updateCheck }}</span>
            <span class="wt-field__value">{{ stamp(updates.lastCheckAt()) }}</span>
          </div>
          @if (updateErrorLabel(); as reason) {
            <p class="wt-field__hint">{{ reason }}</p>
          }
        </div>
        <div class="wt-field">
          <div class="wt-field__head">
            <span class="wt-field__label">{{ ro.settings.connection.updateAvailable }}</span>
            <span class="wt-field__value">{{ updateLabel() }}</span>
          </div>
        </div>
        <div class="wt-settings__actions">
          @if (updates.available()) {
            <button
              type="button"
              class="wt-button wt-button--primary"
              (click)="updates.openDialog()"
            >
              <i class="pi pi-download" aria-hidden="true"></i>
              {{ ro.update.dialog.install }}
            </button>
          } @else {
            <button
              type="button"
              class="wt-button wt-button--primary"
              [disabled]="checking()"
              (click)="runUpdateCheck()"
            >
              <i class="pi pi-refresh" [class.pi-spin]="checking()" aria-hidden="true"></i>
              {{ checking() ? ro.settings.connection.updateChecking : ro.settings.connection.updateNow }}
            </button>
          }
        </div>
      </div>
    </section>
  `,
})
export class SettingsConnection {
  private readonly i18n: I18nService = inject(I18nService);
  private readonly toast: ToastService = inject(ToastService);
  private readonly buildTime: string = inject(BUILD_TIME_TOKEN);

  protected readonly connectivity: ConnectivityService = inject(ConnectivityService);
  protected readonly updates: UpdateService = inject(UpdateService);
  protected readonly APP_VERSION: string = APP_VERSION;
  protected readonly testing = signal<boolean>(false);
  protected readonly checking = signal<boolean>(false);

  protected get ro(): Dict {
    return this.i18n.dict();
  }

  protected readonly statusLabel = computed<string>(() =>
    this.connectivity.isOnline()
      ? this.ro.connectivity.online
      : this.ro.connectivity.offline,
  );

  protected readonly statusSeverity = computed<'success' | 'danger'>(() =>
    this.connectivity.isOnline() ? 'success' : 'danger',
  );

  protected readonly errorLabel = computed<string>(() =>
    this.reasonLabel(this.connectivity.lastError()),
  );

  protected readonly buildStamp = computed<string>(() => this.stamp(this.buildTime));

  protected readonly updateLabel = computed<string>(() =>
    this.updates.available()?.version ?? this.ro.settings.connection.upToDate,
  );

  protected readonly updateErrorLabel = computed<string>(() => {
    const error: UpdateError | null = this.updates.lastError();
    if (error === null) return '';
    const texts: Dict['settings']['connection']['updateError'] =
      this.ro.settings.connection.updateError;
    switch (error.code) {
      case 'timeout':
        return texts.timeout;
      case 'network':
        return texts.network;
      case 'http':
        return texts.http.replace('{status}', String(error.status ?? ''));
      case 'install':
        return texts.install;
    }
  });

  /** Testează conexiunea acum și raportează rezultatul printr-o notificare. */
  protected async runTest(): Promise<void> {
    if (this.testing()) return;
    this.testing.set(true);
    const dict: Dict = this.ro;
    try {
      const ok: boolean = await this.connectivity.testNow();
      if (ok) {
        this.toast.success(dict.settings.connection.testOk);
      } else {
        this.toast.error(dict.settings.connection.testFailed);
      }
    } finally {
      this.testing.set(false);
    }
  }

  /** Verifică actualizările forțat și raportează rezultatul printr-o notificare. */
  protected async runUpdateCheck(): Promise<void> {
    if (this.checking()) return;
    this.checking.set(true);
    const dict: Dict = this.ro;
    try {
      const ok: boolean = await this.updates.check(true);
      if (ok) {
        this.toast.success(dict.settings.connection.updateCheckedOk);
      } else {
        this.toast.error(dict.settings.connection.updateCheckedFail);
      }
    } finally {
      this.checking.set(false);
    }
  }

  private reasonLabel(error: ConnectivityError | null): string {
    if (error === null) return '—';
    const reason: Dict['settings']['connection']['reason'] = this.ro.settings.connection.reason;
    switch (error.code) {
      case 'timeout':
        return reason.timeout;
      case 'network':
        return reason.network;
      case 'http':
        return reason.http.replace('{status}', String(error.status ?? ''));
    }
  }

  protected stamp(value: number | string | null): string {
    if (value === null) return '—';
    const date: Date = new Date(value);
    if (Number.isNaN(date.getTime())) return '—';
    const pad = (part: number): string => String(part).padStart(2, '0');
    return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
  }
}
