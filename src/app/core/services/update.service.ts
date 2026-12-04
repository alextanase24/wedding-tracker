import { Injectable, Signal, isDevMode, signal, WritableSignal } from '@angular/core';
import { DownloadEvent, Update, check } from '@tauri-apps/plugin-updater';
import { relaunch } from '@tauri-apps/plugin-process';

import { UpdateInfo } from '../app-info';

export type UpdateErrorCode = 'network' | 'timeout' | 'http' | 'install';

export interface UpdateError {
  at: number;
  code: UpdateErrorCode;
  status?: number;
}

export interface UpdateProgress {
  percent: number | null;
  downloaded: number;
  total: number | null;
}

const CHECK_TIMEOUT_MS: number = 8_000;

/** Verifică release-ul publicat prin pluginul updater și expune instalarea. */
@Injectable({ providedIn: 'root' })
export class UpdateService {
  private readonly state = signal<UpdateInfo | null>(null);
  readonly available: Signal<UpdateInfo | null> = this.state.asReadonly();
  private readonly checkAt = signal<number | null>(null);
  readonly lastCheckAt: Signal<number | null> = this.checkAt.asReadonly();
  private readonly error = signal<UpdateError | null>(null);
  readonly lastError: Signal<UpdateError | null> = this.error.asReadonly();
  private readonly installingState = signal<boolean>(false);
  readonly installing: Signal<boolean> = this.installingState.asReadonly();
  private readonly progressState = signal<UpdateProgress | null>(null);
  readonly progress: Signal<UpdateProgress | null> = this.progressState.asReadonly();
  private readonly dialogState = signal<boolean>(false);
  readonly dialogOpen: WritableSignal<boolean> = this.dialogState;
  private fetchedOnce: boolean = false;
  private inFlight: Promise<boolean> | null = null;
  private pending: Update | null = null;

  async check(force: boolean = false): Promise<boolean> {
    if (!force && this.isDevMode()) return false;

    if (this.inFlight) return this.inFlight;
    if (this.fetchedOnce && !force) return this.error() === null;

    const run: Promise<boolean> = this.fetchLatest();
    this.inFlight = run;
    try {
      return await run;
    } finally {
      this.inFlight = null;
    }
  }

  async install(): Promise<boolean> {
    const update: Update | null = this.pending;
    if (!update || this.installingState()) return false;
    this.installingState.set(true);
    this.error.set(null);
    this.progressState.set(null);
    try {
      await update.downloadAndInstall((event: DownloadEvent) => this.onDownload(event));
      await relaunch();
      return true;
    } catch {
      this.error.set({ at: Date.now(), code: 'install' });
      return false;
    } finally {
      this.installingState.set(false);
    }
  }

  openDialog(): void {
    this.dialogState.set(true);
  }

  closeDialog(): void {
    this.dialogState.set(false);
  }

  private async fetchLatest(): Promise<boolean> {
    this.fetchedOnce = true;
    try {
      const update: Update | null = await check({ timeout: CHECK_TIMEOUT_MS });
      this.pending = update;
      this.state.set(update ? { version: update.version, notes: update.body ?? '' } : null);
      this.checkAt.set(Date.now());
      this.error.set(null);
      return true;
    } catch (cause: unknown) {
      this.error.set(this.toError(cause));
      return false;
    }
  }

  private onDownload(event: DownloadEvent): void {
    const previous: UpdateProgress | null = this.progressState();
    if (event.event === 'Started') {
      const total: number | null = event.data.contentLength ?? null;
      this.progressState.set({ percent: total === null ? null : 0, downloaded: 0, total });
      return;
    }
    if (event.event === 'Progress') {
      const downloaded: number = (previous?.downloaded ?? 0) + event.data.chunkLength;
      const total: number | null = previous?.total ?? null;
      const percent: number | null = total === null ? null : Math.min(100, Math.round((downloaded / total) * 100));
      this.progressState.set({ percent, downloaded, total });
    }
  }

  private toError(cause: unknown): UpdateError {
    const code: UpdateErrorCode = this.isTimeout(cause) ? 'timeout' : 'network';
    const status: unknown = this.field(cause, 'status');
    return typeof status === 'number' ? { at: Date.now(), code, status } : { at: Date.now(), code };
  }

  private isTimeout(cause: unknown): boolean {
    if (this.field(cause, 'name') === 'AbortError') return true;
    const message: string = typeof cause === 'string' ? cause : String(this.field(cause, 'message') ?? '');
    return /timeout|abort/i.test(message);
  }

  private field(cause: unknown, key: string): unknown {
    if (typeof cause !== 'object' || cause === null || !(key in cause)) return undefined;
    return (cause as Record<string, unknown>)[key];
  }

  protected isDevMode(): boolean {
    return isDevMode();
  }
}
