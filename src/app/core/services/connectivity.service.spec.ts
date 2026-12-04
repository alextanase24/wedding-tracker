import { TestBed } from '@angular/core/testing';

import {
  CONNECTIVITY_PROBE_URL,
  CONNECTIVITY_RETRY_MS,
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

  it('sondează fișierul static din CDN, nu API-ul GitHub', () => {
    expect(CONNECTIVITY_PROBE_URL).toBe(
      'https://raw.githubusercontent.com/alextanase24/wedding-tracker/main/package.json',
    );
    expect(CONNECTIVITY_PROBE_URL).not.toContain('api.github.com');
  });

  it('un răspuns HTTP, oricât de eronat, înseamnă online', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 403 } as Response));
    const service: ConnectivityService = TestBed.inject(ConnectivityService);
    await service.probe(true);
    expect(service.isOnline()).toBe(true);
    expect(fetch).toHaveBeenCalledWith(
      CONNECTIVITY_PROBE_URL,
      expect.objectContaining({ method: 'GET', cache: 'no-store' }),
    );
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

  it('un eșec programează o reîncercare după prima întârziere', async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn().mockRejectedValue(new Error('offline'));
    vi.stubGlobal('fetch', fetchMock);
    const service: ConnectivityService = TestBed.inject(ConnectivityService);
    service.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(service.isOnline()).toBe(false);

    await vi.advanceTimersByTimeAsync(CONNECTIVITY_RETRY_MS[0] - 1);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('o reîncercare reușită readuce starea pe online', async () => {
    vi.useFakeTimers();
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue(okResponse());
    vi.stubGlobal('fetch', fetchMock);
    const service: ConnectivityService = TestBed.inject(ConnectivityService);
    service.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(service.isOnline()).toBe(false);

    await vi.advanceTimersByTimeAsync(CONNECTIVITY_RETRY_MS[0]);
    expect(service.isOnline()).toBe(true);
  });

  it('un succes resetează backoff-ul', async () => {
    vi.useFakeTimers();
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue(okResponse());
    vi.stubGlobal('fetch', fetchMock);
    const service: ConnectivityService = TestBed.inject(ConnectivityService);
    service.start();
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(CONNECTIVITY_RETRY_MS[0]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(CONNECTIVITY_RETRY_MS[1]);
    expect(service.isOnline()).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(3);

    fetchMock.mockRejectedValue(new Error('offline'));
    await service.probe(true);
    expect(fetchMock).toHaveBeenCalledTimes(4);

    await vi.advanceTimersByTimeAsync(CONNECTIVITY_RETRY_MS[0] - 1);
    expect(fetchMock).toHaveBeenCalledTimes(4);

    await vi.advanceTimersByTimeAsync(1);
    expect(fetchMock).toHaveBeenCalledTimes(5);
  });

  it('nu sondează când navigator.onLine este false', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const fetchMock = vi.fn().mockResolvedValue(okResponse());
    vi.stubGlobal('fetch', fetchMock);
    const service: ConnectivityService = TestBed.inject(ConnectivityService);
    await service.probe(true);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(service.isOnline()).toBe(false);
  });

  it('setează lastSuccessAt și golește lastError la succes', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(okResponse()));
    const service: ConnectivityService = TestBed.inject(ConnectivityService);
    await expect(service.testNow()).resolves.toBe(true);
    expect(service.isOnline()).toBe(true);
    expect(service.lastCheckAt()).toBeTypeOf('number');
    expect(service.lastSuccessAt()).toBeTypeOf('number');
    expect(service.lastError()).toBeNull();
  });

  it('marchează timeout când fetch-ul este abortat', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockRejectedValue(new DOMException('Aborted', 'AbortError')),
    );
    const service: ConnectivityService = TestBed.inject(ConnectivityService);
    await service.testNow();
    expect(service.isOnline()).toBe(false);
    expect(service.lastError()).toEqual({ at: expect.any(Number), code: 'timeout' });
  });

  it('marchează HTTP cu statusul primit', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 403 } as Response));
    const service: ConnectivityService = TestBed.inject(ConnectivityService);
    await expect(service.testNow()).resolves.toBe(false);
    expect(service.isOnline()).toBe(true);
    expect(service.lastSuccessAt()).toBeNull();
    expect(service.lastError()).toEqual({ at: expect.any(Number), code: 'http', status: 403 });
  });

  it('marchează network pe TypeError', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    const service: ConnectivityService = TestBed.inject(ConnectivityService);
    await service.testNow();
    expect(service.lastError()?.code).toBe('network');
  });

  it('testNow ocolește throttle-ul', async () => {
    const fetchMock = vi.fn().mockResolvedValue(okResponse());
    vi.stubGlobal('fetch', fetchMock);
    const service: ConnectivityService = TestBed.inject(ConnectivityService);
    await service.testNow();
    await service.testNow();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('ignoră rezultatul unei probe depășite de una mai nouă', async () => {
    let rejectSlow: ((reason: unknown) => void) | undefined;
    const slow: Promise<Response> = new Promise<Response>((_resolve, reject) => {
      rejectSlow = reject;
    });
    const fetchMock = vi
      .fn()
      .mockImplementationOnce(() => slow)
      .mockResolvedValueOnce(okResponse());
    vi.stubGlobal('fetch', fetchMock);
    const service: ConnectivityService = TestBed.inject(ConnectivityService);
    const stale: Promise<boolean> = service.testNow();
    const fresh: Promise<boolean> = service.testNow();
    await expect(fresh).resolves.toBe(true);
    rejectSlow?.(new TypeError('Failed to fetch'));
    await expect(stale).resolves.toBe(false);
    expect(service.isOnline()).toBe(true);
    expect(service.lastError()).toBeNull();
  });
});
