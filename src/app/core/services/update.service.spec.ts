import { TestBed } from '@angular/core/testing';

import { APP_VERSION } from '../app-version';
import { LATEST_RELEASE_URL, UPDATE_CACHE_KEY, UpdateInfo } from '../app-info';
import { UpdateService } from './update.service';

function okResponse(body: unknown): Response {
  return {
    ok: true,
    status: 200,
    json: async () => body,
  } as unknown as Response;
}

describe('UpdateService', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it('expune update-ul când tag-ul e mai nou', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        okResponse({
          tag_name: 'v9.9.9',
          html_url: 'https://github.com/o/r/releases/tag/v9.9.9',
        }),
      ),
    );
    const service: UpdateService = TestBed.inject(UpdateService);
    await service.check();
    expect(service.available()).toEqual({
      version: '9.9.9',
      url: 'https://github.com/o/r/releases/tag/v9.9.9',
    });
    expect(fetch).toHaveBeenCalledWith(LATEST_RELEASE_URL, {
      headers: { Accept: 'application/vnd.github+json' },
    });
  });

  it('nu expune update-ul când tag-ul e identic cu versiunea curentă', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        okResponse({
          tag_name: `v${APP_VERSION}`,
          html_url: 'https://github.com/o/r/releases/tag/current',
        }),
      ),
    );
    const service: UpdateService = TestBed.inject(UpdateService);
    await service.check();
    expect(service.available()).toBeNull();
  });

  it('nu aruncă și nu memorează cache când fetch respinge', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    const service: UpdateService = TestBed.inject(UpdateService);
    await expect(service.check()).resolves.toBeUndefined();
    expect(service.available()).toBeNull();
    expect(localStorage.getItem(UPDATE_CACHE_KEY)).toBeNull();
  });

  it('tratează răspunsul non-ok ca lipsă de update', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 403,
        json: async () => ({}),
      } as unknown as Response),
    );
    const service: UpdateService = TestBed.inject(UpdateService);
    await service.check();
    expect(service.available()).toBeNull();
  });

  it('folosește cache-ul proaspăt fără să apeleze fetch', async () => {
    const cached: UpdateInfo = { version: '8.8.8', url: 'https://github.com/o/r/releases/tag/v8.8.8' };
    localStorage.setItem(UPDATE_CACHE_KEY, JSON.stringify({ at: Date.now(), info: cached }));
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const service: UpdateService = TestBed.inject(UpdateService);
    await service.check();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(service.available()).toEqual(cached);
  });

  it('ignoră JSON invalid în localStorage și face fetch', async () => {
    localStorage.setItem(UPDATE_CACHE_KEY, '{nu este json');
    const fetchMock = vi.fn().mockResolvedValue(
      okResponse({
        tag_name: 'v9.9.9',
        html_url: 'https://github.com/o/r/releases/tag/v9.9.9',
      }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const service: UpdateService = TestBed.inject(UpdateService);
    await expect(service.check()).resolves.toBeUndefined();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(service.available()?.version).toBe('9.9.9');
  });

  it('expune ora verificării după un fetch reușit', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        okResponse({
          tag_name: 'v99.0.0',
          html_url: 'https://github.com/o/r/releases/tag/v99.0.0',
        }),
      ),
    );
    const service: UpdateService = TestBed.inject(UpdateService);
    await service.check();
    expect(service.available()?.version).toBe('99.0.0');
    expect(service.lastCheckAt()).toBeTypeOf('number');
  });

  it('folosește aceeași oră pentru semnal și cache', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        okResponse({
          tag_name: 'v99.0.0',
          html_url: 'https://github.com/o/r/releases/tag/v99.0.0',
        }),
      ),
    );
    const service: UpdateService = TestBed.inject(UpdateService);
    await service.check();
    const raw: string | null = localStorage.getItem(UPDATE_CACHE_KEY);
    expect(raw).not.toBeNull();
    const cached: { at: number } = JSON.parse(raw as string) as { at: number };
    expect(cached.at).toBe(service.lastCheckAt());
  });

  it('expune ora din cache fără să refacă fetch-ul', async () => {
    const cachedAt: number = Date.now() - 1000;
    localStorage.setItem(UPDATE_CACHE_KEY, JSON.stringify({ at: cachedAt, info: null }));
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const service: UpdateService = TestBed.inject(UpdateService);
    await service.check();
    expect(service.lastCheckAt()).toBe(cachedAt);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('lasă ora neschimbată când fetch-ul eșuează', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    const service: UpdateService = TestBed.inject(UpdateService);
    await service.check();
    expect(service.lastCheckAt()).toBeNull();
  });

  it('lasă ora neschimbată pe răspuns non-ok', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 403 } as Response));
    const service: UpdateService = TestBed.inject(UpdateService);
    await service.check();
    expect(service.lastCheckAt()).toBeNull();
  });
});
