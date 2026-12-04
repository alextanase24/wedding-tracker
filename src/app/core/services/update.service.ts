import { Injectable, Signal, isDevMode, signal } from '@angular/core';

import { APP_VERSION } from '../app-version';
import { LATEST_RELEASE_URL, UpdateInfo } from '../app-info';
import { isNewerVersion } from '../version';

export type UpdateErrorCode = 'timeout' | 'network' | 'http' | 'ratelimit';

export interface UpdateError {
  at: number;
  code: UpdateErrorCode;
  status?: number;
}

const REQUEST_TIMEOUT_MS: number = 8_000;
const LEGACY_CACHE_KEY: string = 'wt:update-check';

/** Verifică ultimul release GitHub și expune eventuala versiune nouă. */
@Injectable({ providedIn: 'root' })
export class UpdateService {
  private readonly state = signal<UpdateInfo | null>(null);
  readonly available: Signal<UpdateInfo | null> = this.state.asReadonly();
  private readonly checkAt = signal<number | null>(null);
  readonly lastCheckAt: Signal<number | null> = this.checkAt.asReadonly();
  private readonly error = signal<UpdateError | null>(null);
  readonly lastError: Signal<UpdateError | null> = this.error.asReadonly();
  private fetchedOnce: boolean = false;
  private legacyCleared: boolean = false;
  private inFlight: Promise<boolean> | null = null;

  async check(force: boolean = false): Promise<boolean> {
    if (!force && this.isDevMode()) return false;

    this.clearLegacyCache();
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

  private async fetchLatest(): Promise<boolean> {
    this.fetchedOnce = true;
    const controller: AbortController = new AbortController();
    const timer: ReturnType<typeof setTimeout> = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      const response: Response = await fetch(LATEST_RELEASE_URL, {
        headers: { Accept: 'application/vnd.github+json' },
        signal: controller.signal,
      });
      if (!response.ok) {
        const code: UpdateErrorCode = response.status === 403 || response.status === 429 ? 'ratelimit' : 'http';
        this.error.set({ at: Date.now(), code, status: response.status });
        return false;
      }
      const payload: unknown = await response.json();
      this.state.set(this.toInfo(payload));
      this.checkAt.set(Date.now());
      this.error.set(null);
      return true;
    } catch (cause: unknown) {
      const code: UpdateErrorCode = this.isAbort(cause) ? 'timeout' : 'network';
      this.error.set({ at: Date.now(), code });
      return false;
    } finally {
      clearTimeout(timer);
    }
  }

  private isAbort(cause: unknown): boolean {
    if (typeof cause !== 'object' || cause === null || !('name' in cause)) return false;
    return cause.name === 'AbortError';
  }

  protected isDevMode(): boolean {
    return isDevMode();
  }

  private clearLegacyCache(): void {
    if (this.legacyCleared) return;
    this.legacyCleared = true;
    try {
      localStorage.removeItem(LEGACY_CACHE_KEY);
    } catch {
      /* storage indisponibil */
    }
  }

  private toInfo(payload: unknown): UpdateInfo | null {
    if (typeof payload !== 'object' || payload === null) return null;
    const record: Record<string, unknown> = payload as Record<string, unknown>;
    const tag: unknown = record['tag_name'];
    const url: unknown = record['html_url'];
    if (typeof tag !== 'string' || typeof url !== 'string') return null;
    const version: string = tag.replace(/^v/i, '').trim();
    return isNewerVersion(version, APP_VERSION) ? { version, url } : null;
  }
}
