import { TestBed } from '@angular/core/testing';

import { ApiService } from '../api.service';
import { MAX_SAVED, SavedColor, SavedColorsService } from './saved-colors.service';

interface ApiMock {
  settingsGet: ReturnType<typeof vi.fn>;
  settingsSet: ReturnType<typeof vi.fn>;
}

describe('SavedColorsService', () => {
  let api: ApiMock;
  let service: SavedColorsService;

  beforeEach((): void => {
    api = {
      settingsGet: vi.fn().mockResolvedValue(null),
      settingsSet: vi.fn().mockResolvedValue(undefined),
    };
    TestBed.configureTestingModule({
      providers: [{ provide: ApiService, useValue: api }],
    });
    service = TestBed.inject(SavedColorsService);
  });

  it('normalizează valoarea la litere mici și numele implicit este valoarea', async (): Promise<void> => {
    const added: boolean = await service.add('primary', '#AABBCC');

    expect(added).toBe(true);
    expect(service.colors('primary')()).toEqual([{ name: '#aabbcc', value: '#aabbcc' }]);
    expect(api.settingsSet).toHaveBeenCalledWith(
      'custom_colors_primary',
      JSON.stringify([{ name: '#aabbcc', value: '#aabbcc' }]),
    );
  });

  it('taie spațiile din nume, păstrând valoarea normalizată', async (): Promise<void> => {
    await service.add('primary', '#112233', '  Nuanță  ');

    expect(service.colors('primary')()).toEqual([{ name: 'Nuanță', value: '#112233' }]);
  });

  it('respinge o valoare duplicată în același rol', async (): Promise<void> => {
    await service.add('primary', '#aabbcc');

    const added: boolean = await service.add('primary', '#AABBCC', 'alta');

    expect(added).toBe(false);
    expect(service.colors('primary')()).toHaveLength(1);
    expect(api.settingsSet).toHaveBeenCalledTimes(1);
  });

  it('respinge a 21-a culoare și raportează lista plină', async (): Promise<void> => {
    for (let i = 0; i < MAX_SAVED; i++) {
      await service.add('primary', `#${i.toString(16).padStart(2, '0')}0000`);
    }

    const added: boolean = await service.add('primary', '#ffffff');

    expect(service.colors('primary')()).toHaveLength(MAX_SAVED);
    expect(service.isFull('primary')()).toBe(true);
    expect(service.isFull('secondary')()).toBe(false);
    expect(added).toBe(false);
  });

  it('respinge valorile care nu sunt hex pe șase cifre', async (): Promise<void> => {
    expect(await service.add('primary', '#12')).toBe(false);
    expect(await service.add('primary', 'red')).toBe(false);
    expect(await service.add('primary', '#12345g')).toBe(false);
    expect(service.colors('primary')()).toEqual([]);
    expect(api.settingsSet).not.toHaveBeenCalled();
  });

  it('remove filtrează și persistă lista rămasă', async (): Promise<void> => {
    await service.add('primary', '#111111');
    await service.add('primary', '#222222');

    await service.remove('primary', '#111111');

    expect(service.colors('primary')()).toEqual([{ name: '#222222', value: '#222222' }]);
    expect(api.settingsSet).toHaveBeenLastCalledWith(
      'custom_colors_primary',
      JSON.stringify([{ name: '#222222', value: '#222222' }]),
    );
  });

  it('ține rolurile complet separate, cu chei proprii', async (): Promise<void> => {
    await service.add('primary', '#111111');
    await service.add('secondary', '#222222');

    expect(service.colors('primary')()).toEqual([{ name: '#111111', value: '#111111' }]);
    expect(service.colors('secondary')()).toEqual([{ name: '#222222', value: '#222222' }]);
    expect(api.settingsSet).toHaveBeenCalledWith('custom_colors_secondary', expect.any(String));
  });

  it('load tolerează non-JSON și elimină intrările invalide sau duplicate', async (): Promise<void> => {
    api.settingsGet.mockImplementation((key: string): Promise<string | null> =>
      Promise.resolve(
        key === 'custom_colors_primary'
          ? '{nu-e-json'
          : JSON.stringify([
              { name: 'Ok', value: '#AABBCC' },
              { name: 'dup', value: '#aabbcc' },
              { name: 'scurt', value: '#12' },
              'text',
              null,
              { name: 'Fără valoare' },
              { value: '#00ff00' },
            ]),
      ),
    );

    await service.load();

    expect(service.colors('primary')()).toEqual([]);
    expect(service.colors('secondary')()).toEqual([
      { name: 'Ok', value: '#aabbcc' },
      { name: '#00ff00', value: '#00ff00' },
    ]);
  });

  it('load limitează lista la 20 de intrări valide', async (): Promise<void> => {
    const stored: SavedColor[] = Array.from({ length: 25 }, (_, i: number) => ({
      name: `c${i}`,
      value: `#${i.toString(16).padStart(2, '0')}0000`,
    }));
    api.settingsGet.mockResolvedValue(JSON.stringify(stored));

    await service.load();

    expect(service.colors('primary')()).toHaveLength(MAX_SAVED);
  });
});
