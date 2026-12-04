import { Injectable, Signal, signal } from '@angular/core';

/** Endpoint GitHub folosit ca sondă de conectivitate. */
export const CONNECTIVITY_PROBE_URL: string = 'https://api.github.com/rate_limit';

/** Intervalul minim între sonde (30s). */
export const CONNECTIVITY_THROTTLE_MS: number = 30_000;

/** Timeout-ul unei sonde (5s). */
export const CONNECTIVITY_TIMEOUT_MS: number = 5_000;

/** Urmărește starea conexiunii prin evenimente de browser, corectate de o sondă HTTP. */
@Injectable({ providedIn: 'root' })
export class ConnectivityService {
  private readonly state = signal<boolean>(
    typeof navigator === 'undefined' ? true : navigator.onLine !== false,
  );
  readonly isOnline: Signal<boolean> = this.state.asReadonly();

  private started: boolean = false;
  private lastProbeAt: number = 0;

  private readonly onOnline = (): void => {
    this.state.set(true);
    void this.probe();
  };

  private readonly onOffline = (): void => {
    this.state.set(false);
  };

  private readonly onVisibility = (): void => {
    if (document.visibilityState === 'visible') void this.probe();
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
    const now: number = Date.now();
    if (!force && now - this.lastProbeAt < CONNECTIVITY_THROTTLE_MS) return;
    this.lastProbeAt = now;

    const controller: AbortController = new AbortController();
    const timer: ReturnType<typeof setTimeout> = setTimeout(
      () => controller.abort(),
      CONNECTIVITY_TIMEOUT_MS,
    );
    try {
      await fetch(CONNECTIVITY_PROBE_URL, {
        method: 'HEAD',
        cache: 'no-store',
        signal: controller.signal,
      });
      this.state.set(true);
    } catch {
      this.state.set(false);
    } finally {
      clearTimeout(timer);
    }
  }
}
