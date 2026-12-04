import { TestBed } from '@angular/core/testing';

import {
  CONNECTIVITY_PROBE_URL,
  CONNECTIVITY_THROTTLE_MS,
  CONNECTIVITY_TIMEOUT_MS,
  ConnectivityService,
} from './connectivity.service';

function okResponse(): Response {
  return { ok: true, status: 200 } as unknown as Response;
}

describe('ConnectivityService', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('pornește de la valoarea lui navigator.onLine', () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const service: ConnectivityService = TestBed.inject(ConnectivityService);
    expect(service.isOnline()).toBe(false);
  });

  it('eventul offline setează imediat starea pe false', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(okResponse()));
    const service: ConnectivityService = TestBed.inject(ConnectivityService);
    service.start();
    await Promise.resolve();
    window.dispatchEvent(new Event('offline'));
    expect(service.isOnline()).toBe(false);
  });

  it('eventul online setează imediat starea pe true', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(okResponse()));
    const service: ConnectivityService = TestBed.inject(ConnectivityService);
    service.start();
    await Promise.resolve();
    window.dispatchEvent(new Event('offline'));
    window.dispatchEvent(new Event('online'));
    expect(service.isOnline()).toBe(true);
  });

  it('un răspuns HTTP, oricât de eronat, înseamnă online', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 403 } as Response));
    const service: ConnectivityService = TestBed.inject(ConnectivityService);
    await service.probe(true);
    expect(service.isOnline()).toBe(true);
    expect(fetch).toHaveBeenCalledWith(CONNECTIVITY_PROBE_URL, expect.anything());
  });

  it('o respingere a fetch-ului înseamnă offline', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    const service: ConnectivityService = TestBed.inject(ConnectivityService);
    await service.probe(true);
    expect(service.isOnline()).toBe(false);
  });

  it('blochează o a doua verificare imediată', async () => {
    const fetchMock = vi.fn().mockResolvedValue(okResponse());
    vi.stubGlobal('fetch', fetchMock);
    const service: ConnectivityService = TestBed.inject(ConnectivityService);
    await service.probe();
    await service.probe();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('timeout-ul se rezolvă, nu respinge', async () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      'fetch',
      vi.fn(
        (_url: string, init?: RequestInit) =>
          new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () =>
              reject(new DOMException('Aborted', 'AbortError')),
            );
          }),
      ),
    );
    const service: ConnectivityService = TestBed.inject(ConnectivityService);
    const pending: Promise<void> = service.probe(true);
    await vi.advanceTimersByTimeAsync(CONNECTIVITY_TIMEOUT_MS);
    await expect(pending).resolves.toBeUndefined();
    expect(service.isOnline()).toBe(false);
    expect(CONNECTIVITY_THROTTLE_MS).toBe(30_000);
  });
});
