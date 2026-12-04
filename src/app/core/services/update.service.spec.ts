import { LATEST_RELEASE_URL, UpdateInfo } from '../app-info';
import { UpdateError, UpdateService } from './update.service';

class TestUpdateService extends UpdateService {
  devMode: boolean = false;

  protected override isDevMode(): boolean {
    return this.devMode;
  }
}

function okResponse(body: unknown): Response {
  return {
    ok: true,
    status: 200,
    json: async () => body,
  } as unknown as Response;
}

function statusResponse(status: number): Response {
  return { ok: false, status, json: async () => ({}) } as unknown as Response;
}

function release(tag: string): Response {
  return okResponse({ tag_name: tag, html_url: `https://github.com/o/r/releases/tag/${tag}` });
}

describe('UpdateService', () => {
  let service: TestUpdateService;

  beforeEach(() => {
    localStorage.clear();
    service = new TestUpdateService();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
    localStorage.clear();
  });

  it('expune update-ul când tag-ul e mai nou', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(release('v9.9.9')));
    await expect(service.check()).resolves.toBe(true);
    expect(service.available()).toEqual({
      version: '9.9.9',
      url: 'https://github.com/o/r/releases/tag/v9.9.9',
    });
    expect(fetch).toHaveBeenCalledWith(LATEST_RELEASE_URL, {
      headers: { Accept: 'application/vnd.github+json' },
      signal: expect.any(AbortSignal),
    });
  });

  it('nu expune update-ul când tag-ul e identic cu versiunea curentă', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(release('v0.0.0')));
    await service.check();
    expect(service.available()).toBeNull();
  });

  it('face un singur fetch pentru două apeluri', async () => {
    const fetchMock = vi.fn().mockResolvedValue(release('v9.9.9'));
    vi.stubGlobal('fetch', fetchMock);
    await expect(service.check()).resolves.toBe(true);
    await expect(service.check()).resolves.toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('reface fetch-ul la force', async () => {
    const fetchMock = vi.fn().mockResolvedValue(release('v9.9.9'));
    vi.stubGlobal('fetch', fetchMock);
    await service.check();
    await service.check(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('partajează fetch-ul în curs între apeluri concurente', async () => {
    const fetchMock = vi.fn().mockResolvedValue(release('v9.9.9'));
    vi.stubGlobal('fetch', fetchMock);
    const [first, second] = await Promise.all([service.check(), service.check(true)]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect([first, second]).toEqual([true, true]);
  });

  it('marchează 403 ca ratelimit și păstrează update-ul găsit', async () => {
    const found: UpdateInfo = { version: '9.9.9', url: 'https://github.com/o/r/releases/tag/v9.9.9' };
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(release('v9.9.9')).mockResolvedValueOnce(statusResponse(403)));
    await service.check();
    const checkedAt: number | null = service.lastCheckAt();
    await expect(service.check(true)).resolves.toBe(false);
    expect(service.lastError()).toEqual(expect.objectContaining({ code: 'ratelimit', status: 403 }));
    expect(service.available()).toEqual(found);
    expect(service.lastCheckAt()).toBe(checkedAt);
  });

  it('marchează alte răspunsuri non-ok ca http', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(statusResponse(500)));
    await expect(service.check()).resolves.toBe(false);
    expect(service.lastError()).toEqual(expect.objectContaining({ code: 'http', status: 500 }));
    expect(service.lastCheckAt()).toBeNull();
  });

  it('marchează o eroare de rețea', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    await expect(service.check()).resolves.toBe(false);
    const error: UpdateError | null = service.lastError();
    expect(error?.code).toBe('network');
    expect(error?.at).toBeTypeOf('number');
    expect(service.lastCheckAt()).toBeNull();
  });

  it('curăță eroarea după o verificare reușită', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(release('v9.9.9')));
    await service.check();
    expect(service.lastError()).not.toBeNull();
    await expect(service.check(true)).resolves.toBe(true);
    expect(service.lastError()).toBeNull();
    expect(service.lastCheckAt()).toBeTypeOf('number');
  });

  it('șterge cheia de cache legacy', async () => {
    localStorage.setItem('wt:update-check', '{"at":1,"info":null}');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(release('v9.9.9')));
    await service.check();
    expect(localStorage.getItem('wt:update-check')).toBeNull();
  });

  it('anulează fetch-ul după 8 secunde', async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn(
      (_url: string, init?: RequestInit): Promise<Response> =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
        }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const pending: Promise<boolean> = service.check();
    await vi.advanceTimersByTimeAsync(8_000);
    await expect(pending).resolves.toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(service.lastError()?.code).toBe('timeout');
    expect(service.lastCheckAt()).toBeNull();
  });

  it('nu interoghează GitHub în dev mode fără force', async () => {
    service.devMode = true;
    const fetchMock = vi.fn().mockResolvedValue(release('v9.9.9'));
    vi.stubGlobal('fetch', fetchMock);
    await expect(service.check()).resolves.toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(service.lastError()).toBeNull();
    expect(service.lastCheckAt()).toBeNull();
  });

  it('interoghează GitHub în dev mode la force', async () => {
    service.devMode = true;
    const fetchMock = vi.fn().mockResolvedValue(release('v9.9.9'));
    vi.stubGlobal('fetch', fetchMock);
    await expect(service.check(true)).resolves.toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(service.available()?.version).toBe('9.9.9');
  });
});
