import { Injectable, Signal, signal } from '@angular/core';

/** Endpoint GitHub folosit ca sondă de conectivitate. */
export const CONNECTIVITY_PROBE_URL: string =
  'https://raw.githubusercontent.com/alextanase24/wedding-tracker/main/package.json';

/** Intervalul minim între sonde (30s). */
export const CONNECTIVITY_THROTTLE_MS: number = 30_000;

/** Timeout-ul unei sonde (5s). */
export const CONNECTIVITY_TIMEOUT_MS: number = 5_000;

/** Întârzierile de reîncercare după o sondă eșuată (5s, 15s, 30s). */
export const CONNECTIVITY_RETRY_MS: readonly number[] = [5_000, 15_000, 30_000];

/** Codul motivului pentru care ultima sondă a eșuat. */
export type ConnectivityErrorCode = 'timeout' | 'network' | 'http';

/** Detaliile ultimei sonde eșuate. */
export interface ConnectivityError {
  at: number;
  code: ConnectivityErrorCode;
  status?: number;
}

/** Urmărește starea conexiunii prin evenimente de browser, corectate de o sondă HTTP. */
@Injectable({ providedIn: 'root' })
export class ConnectivityService {
  private readonly state = signal<boolean>(
    typeof navigator === 'undefined' ? true : navigator.onLine !== false,
  );
  readonly isOnline: Signal<boolean> = this.state.asReadonly();

  private readonly checkAt = signal<number | null>(null);
  private readonly successAt = signal<number | null>(null);
  private readonly error = signal<ConnectivityError | null>(null);
  readonly lastCheckAt: Signal<number | null> = this.checkAt.asReadonly();
  readonly lastSuccessAt: Signal<number | null> = this.successAt.asReadonly();
  readonly lastError: Signal<ConnectivityError | null> = this.error.asReadonly();

  private started: boolean = false;
  private lastProbeAt: number = 0;
  private probeSeq: number = 0;
  private retryAttempt: number = 0;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;

  private readonly onOnline = (): void => {
    this.state.set(true);
    this.retryAttempt = 0;
    this.clearRetry();
    void this.probe(true);
  };

  private readonly onOffline = (): void => {
    this.state.set(false);
    this.retryAttempt = 0;
    this.clearRetry();
  };

  private readonly onVisibility = (): void => {
    if (document.visibilityState === 'visible') void this.probe(true);
  };

  start(): void {
    if (this.started) return;
    this.started = true;
    window.addEventListener('online', this.onOnline);
    window.addEventListener('offline', this.onOffline);
    document.addEventListener('visibilitychange', this.onVisibility);
    void this.probe();
  }

  async probe(force: boolean = false): Promise<void> {
    await this.runProbe(force);
  }

  async testNow(): Promise<boolean> {
    return this.runProbe(true);
  }

  private async runProbe(force: boolean): Promise<boolean> {
    if (navigator.onLine === false) {
      this.state.set(false);
      this.clearRetry();
      return false;
    }

    const now: number = Date.now();
    if (!force && now - this.lastProbeAt < CONNECTIVITY_THROTTLE_MS) return this.state();
    this.lastProbeAt = now;
    const seq: number = ++this.probeSeq;

    const controller: AbortController = new AbortController();
    const timer: ReturnType<typeof setTimeout> = setTimeout(
      () => controller.abort(),
      CONNECTIVITY_TIMEOUT_MS,
    );
    try {
      const response: Response = await fetch(CONNECTIVITY_PROBE_URL, {
        method: 'GET',
        cache: 'no-store',
        signal: controller.signal,
      });
      if (seq !== this.probeSeq) return response.ok;
      this.state.set(true);
      this.retryAttempt = 0;
      this.clearRetry();
      if (!response.ok) {
        this.error.set({ at: Date.now(), code: 'http', status: response.status });
        return false;
      }
      this.error.set(null);
      this.successAt.set(Date.now());
      return true;
    } catch (error: unknown) {
      if (seq !== this.probeSeq) return false;
      this.error.set({
        at: Date.now(),
        code: this.isAbortError(error) ? 'timeout' : 'network',
      });
      this.state.set(false);
      this.scheduleRetry();
      return false;
    } finally {
      clearTimeout(timer);
      if (seq === this.probeSeq) this.checkAt.set(Date.now());
    }
  }

  private isAbortError(error: unknown): boolean {
    if (error instanceof DOMException && error.name === 'AbortError') return true;
    return (
      typeof error === 'object' &&
      error !== null &&
      (error as { name?: unknown }).name === 'AbortError'
    );
  }

  private scheduleRetry(): void {
    if (!this.started || this.retryTimer !== null) return;
    const index: number = Math.min(this.retryAttempt, CONNECTIVITY_RETRY_MS.length - 1);
    const delay: number = CONNECTIVITY_RETRY_MS[index];
    this.retryAttempt += 1;
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      void this.probe(true);
    }, delay);
  }

  private clearRetry(): void {
    if (this.retryTimer === null) return;
    clearTimeout(this.retryTimer);
    this.retryTimer = null;
  }
}
