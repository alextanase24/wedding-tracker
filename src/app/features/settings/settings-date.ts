import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { open, save } from '@tauri-apps/plugin-dialog';

import { Breadcrumb } from '../../shared/ui/breadcrumb/breadcrumb';
import { ApiService } from '../../core/api.service';
import { Dict } from '../../core/i18n/dict';
import { I18nService } from '../../core/i18n/i18n.service';
import { DataImportReport } from '../../core/models';
import { ConfirmService } from '../../core/services/confirm.service';
import { ToastService } from '../../core/services/toast.service';

/** Filtrele dialogurilor de fișiere pentru copiile bazei de date. */
const DB_FILTERS = [{ name: 'SQLite', extensions: ['db'] }];

/** Sub-pagina de date: export și import complet al bazei de date. */
@Component({
  selector: 'app-settings-date',
  imports: [Breadcrumb],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="wt-module wt-settings wt-settings-enter">
      <app-breadcrumb [currentLabel]="ro.settings.date.title" />

      <div class="wt-settings__section">
        <h2 class="wt-settings__heading">{{ ro.settings.date.exportTitle }}</h2>
        <p class="wt-settings__hint">{{ ro.settings.date.exportDescription }}</p>
        <div class="wt-settings__actions">
          <button
            type="button"
            class="wt-button wt-button--primary"
            [disabled]="busy()"
            (click)="exportData()"
          >
            <i class="pi pi-download" aria-hidden="true"></i>
            {{ ro.settings.date.exportButton }}
          </button>
        </div>
      </div>

      <div class="wt-settings__section">
        <h2 class="wt-settings__heading">{{ ro.settings.date.importTitle }}</h2>
        <p class="wt-settings__hint">{{ ro.settings.date.importDescription }}</p>
        <div class="wt-settings__actions">
          <button
            type="button"
            class="wt-button wt-button--danger"
            [disabled]="busy()"
            (click)="importData()"
          >
            <i class="pi pi-upload" aria-hidden="true"></i>
            {{ ro.settings.date.importButton }}
          </button>
        </div>
      </div>
    </section>
  `,
})
export class SettingsDate {
  private readonly api: ApiService = inject(ApiService);
  private readonly i18n: I18nService = inject(I18nService);
  private readonly confirm: ConfirmService = inject(ConfirmService);
  private readonly toast: ToastService = inject(ToastService);

  protected readonly busy = signal<boolean>(false);

  protected get ro(): Dict {
    return this.i18n.dict();
  }

  /** Cere destinația și exportă baza de date. */
  protected async exportData(): Promise<void> {
    const dict: Dict = this.ro;
    try {
      const path = await save({
        defaultPath: `wedding-tracker-backup-${new Date().toISOString().slice(0, 10)}.db`,
        filters: DB_FILTERS,
      });
      if (!path) {
        return;
      }
      this.busy.set(true);
      await this.api.dataExport(path);
      this.toast.success(dict.settings.date.exportSuccess);
    } catch (error) {
      this.toast.error(`${dict.settings.date.error} ${this.describe(error)}`);
    } finally {
      this.busy.set(false);
    }
  }

  /** Cere fișierul, confirmă înlocuirea datelor și importă baza de date. */
  protected async importData(): Promise<void> {
    const dict: Dict = this.ro;
    try {
      const selection = await open({ multiple: false, filters: DB_FILTERS });
      const path: string | null = Array.isArray(selection) ? (selection[0] ?? null) : selection;
      if (!path) {
        return;
      }
      const accepted: boolean = await this.confirm.confirm({
        title: dict.settings.date.importTitle,
        message: dict.settings.date.importConfirm,
        okLabel: dict.settings.date.importAccept,
        cancelLabel: dict.dialog.cancel,
        danger: true,
      });
      if (!accepted) {
        return;
      }
      this.busy.set(true);
      const _report: DataImportReport = await this.api.dataImport(path);
      this.toast.success(dict.settings.date.importSuccess);
      // Reîncărcarea readuce stările din baza de date deja schimbată de backend.
      setTimeout(() => window.location.reload(), 1200);
    } catch (error) {
      this.toast.error(`${dict.settings.date.error} ${this.describe(error)}`);
    } finally {
      this.busy.set(false);
    }
  }

  private describe(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
  }
}
