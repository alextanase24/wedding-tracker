import { DownloadEvent, Update, check } from '@tauri-apps/plugin-updater';
import { relaunch } from '@tauri-apps/plugin-process';

import { UpdateError, UpdateService } from './update.service';

vi.mock('@tauri-apps/plugin-updater', () => ({ check: vi.fn() }));
vi.mock('@tauri-apps/plugin-process', () => ({ relaunch: vi.fn() }));

const checkMock = vi.mocked(check);
const relaunchMock = vi.mocked(relaunch);

class TestUpdateService extends UpdateService {
  devMode: boolean = false;

  protected override isDevMode(): boolean {
    return this.devMode;
  }
}

function fakeUpdate(events: DownloadEvent[] = [], failure?: Error): Update {
  return {
    version: '0.10.0',
    body: 'fix',
    downloadAndInstall: vi.fn(async (onEvent?: (event: DownloadEvent) => void): Promise<void> => {
      for (const event of events) onEvent?.(event);
      if (failure) throw failure;
    }),
  } as unknown as Update;
}

describe('UpdateService', () => {
  let service: TestUpdateService;

  beforeEach(() => {
    vi.clearAllMocks();
    checkMock.mockResolvedValue(null);
    relaunchMock.mockResolvedValue(undefined);
    service = new TestUpdateService();
  });

  it('nu interoghează în dev mode fără force', async () => {
    service.devMode = true;
    await expect(service.check()).resolves.toBe(false);
    expect(checkMock).not.toHaveBeenCalled();
    expect(service.lastError()).toBeNull();
    expect(service.lastCheckAt()).toBeNull();
  });

  it('o singură verificare per sesiune', async () => {
    await service.check();
    await expect(service.check()).resolves.toBe(true);
    expect(checkMock).toHaveBeenCalledTimes(1);
  });

  it('force reface verificarea', async () => {
    await service.check();
    await service.check(true);
    expect(checkMock).toHaveBeenCalledTimes(2);
  });

  it('partajează verificarea concurentă', async () => {
    const [first, second] = await Promise.all([service.check(), service.check(true)]);
    expect(checkMock).toHaveBeenCalledTimes(1);
    expect([first, second]).toEqual([true, true]);
  });

  it('expune versiunea și notele', async () => {
    checkMock.mockResolvedValue(fakeUpdate());
    await expect(service.check()).resolves.toBe(true);
    expect(service.available()).toEqual({ version: '0.10.0', notes: 'fix' });
  });

  it('marchează o eroare de rețea', async () => {
    checkMock.mockRejectedValue(new Error('offline'));
    await expect(service.check()).resolves.toBe(false);
    const error: UpdateError | null = service.lastError();
    expect(error?.code).toBe('network');
    expect(error?.at).toBeTypeOf('number');
    expect(service.lastCheckAt()).toBeNull();
  });

  it('marchează eroarea de timeout', async () => {
    checkMock.mockRejectedValue(new DOMException('Aborted', 'AbortError'));
    await expect(service.check()).resolves.toBe(false);
    expect(service.lastError()?.code).toBe('timeout');
  });

  it('curăță eroarea după verificare reușită', async () => {
    checkMock.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(fakeUpdate());
    await service.check();
    expect(service.lastError()).not.toBeNull();
    await expect(service.check(true)).resolves.toBe(true);
    expect(service.lastError()).toBeNull();
    expect(service.lastCheckAt()).toBeTypeOf('number');
  });

  it('install emite progres', async () => {
    checkMock.mockResolvedValue(
      fakeUpdate([
        { event: 'Started', data: { contentLength: 100 } },
        { event: 'Progress', data: { chunkLength: 50 } },
        { event: 'Finished' },
      ]),
    );
    await service.check();
    await expect(service.install()).resolves.toBe(true);
    expect(service.progress()?.percent).toBe(50);
  });

  it('install fără contentLength raportează progres indeterminat', async () => {
    checkMock.mockResolvedValue(
      fakeUpdate([
        { event: 'Started', data: {} },
        { event: 'Progress', data: { chunkLength: 50 } },
        { event: 'Finished' },
      ]),
    );
    await service.check();
    await service.install();
    expect(service.progress()?.percent).toBeNull();
    expect(service.progress()?.downloaded).toBe(50);
  });

  it('install eșuat nu relansează', async () => {
    checkMock.mockResolvedValue(fakeUpdate([], new Error('bad signature')));
    await service.check();
    await expect(service.install()).resolves.toBe(false);
    expect(service.lastError()?.code).toBe('install');
    expect(service.installing()).toBe(false);
    expect(relaunchMock).not.toHaveBeenCalled();
  });

  it('relansează după instalare', async () => {
    checkMock.mockResolvedValue(fakeUpdate());
    await service.check();
    await service.install();
    expect(relaunchMock).toHaveBeenCalledTimes(1);
  });
});
