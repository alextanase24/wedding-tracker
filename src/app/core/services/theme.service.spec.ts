import { TestBed } from '@angular/core/testing';
import { providePrimeNG } from 'primeng/config';

import { ApiService } from '../api.service';
import {
  DEFAULT_SECONDARY,
  SECONDARY_OPTIONS,
  THEME_OPTIONS,
  WEDDING_PRESET,
} from '../theme/theme.config';
import { ThemeService } from './theme.service';

/** Valorile implicite ale temei, pentru aserțiunea de resetare completă. */
const DEFAULTS = {
  mode: 'system',
  primary: 'blue',
  secondary: DEFAULT_SECONDARY,
  radius: 'md',
  secondaryChrome: true,
  secondaryUi: true,
} as const;

/** Hex-ul unui accent secundar presetat. */
function secondaryHex(key: string): `#${string}` {
  return SECONDARY_OPTIONS.find((option) => option.key === key)?.hex ?? DEFAULT_SECONDARY;
}

interface ApiMock {
  settingsGet: ReturnType<typeof vi.fn>;
  settingsSet: ReturnType<typeof vi.fn>;
}

/** Media query-ul de culoare controlabil din teste. */
let systemMedia: { matches: boolean };

/** Instalează un `matchMedia` controlabil și întoarce obiectul său. */
function installSystemMedia(matches: boolean): { matches: boolean } {
  systemMedia = { matches };
  const media = {
    get matches(): boolean {
      return systemMedia.matches;
    },
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  } as unknown as MediaQueryList;
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: () => media,
  });
  return systemMedia;
}

describe('ThemeService', () => {
  let api: ApiMock;
  let service: ThemeService;

  beforeEach(() => {
    installSystemMedia(false);
    api = {
      settingsGet: vi.fn().mockResolvedValue(null),
      settingsSet: vi.fn().mockResolvedValue(undefined),
    };
    TestBed.configureTestingModule({
      providers: [
        providePrimeNG({ theme: { preset: WEDDING_PRESET, options: THEME_OPTIONS } }),
        { provide: ApiService, useValue: api },
      ],
    });
    service = TestBed.inject(ThemeService);
  });

  afterEach(() => {
    document.documentElement.className = '';
    document.documentElement.style.colorScheme = '';
    document.documentElement.style.removeProperty('--wt-secondary');
  });

  it('încarcă preferințele salvate și le aplică', async () => {
    systemMedia.matches = false;
    api.settingsGet.mockResolvedValue(
      JSON.stringify({ mode: 'dark', primary: 'green', secondary: 'purple', radius: 'lg' }),
    );

    await service.load();

    expect(api.settingsGet).toHaveBeenCalledWith('theme');
    expect(service.mode()).toBe('dark');
    expect(service.primary()).toBe('green');
    expect(service.secondary()).toBe(secondaryHex('purple'));
    expect(service.radius()).toBe('lg');
    expect(document.documentElement.classList.contains('wt-dark')).toBe(true);
    expect(document.documentElement.style.colorScheme).toBe('dark');
    expect(service.effectiveDark()).toBe(true);
  });

  it('folosește valorile implicite când nu există setări', async () => {
    systemMedia.matches = false;
    api.settingsGet.mockResolvedValue(null);

    await service.load();

    expect(service.mode()).toBe('system');
    expect(service.primary()).toBe('blue');
    expect(service.secondary()).toBe(DEFAULT_SECONDARY);
    expect(service.radius()).toBe('md');
    expect(service.secondaryChrome()).toBe(true);
    expect(service.secondaryUi()).toBe(true);
    expect(document.documentElement.classList.contains('wt-dark')).toBe(false);
  });

  it('modul system urmează preferința sistemului (matchMedia)', async () => {
    systemMedia.matches = true;
    api.settingsGet.mockResolvedValue(JSON.stringify({ mode: 'system' }));

    await service.load();

    expect(document.documentElement.classList.contains('wt-dark')).toBe(true);
    expect(service.effectiveDark()).toBe(true);
  });

  it('previzualizarea nu persistă, iar save persistă sub cheia theme', () => {
    systemMedia.matches = false;
    service.previewMode('dark');
    service.previewPrimary('purple');
    service.previewSecondary(secondaryHex('orange'));

    expect(document.documentElement.classList.contains('wt-dark')).toBe(true);
    expect(service.isDirty()).toBe(true);
    expect(api.settingsSet).not.toHaveBeenCalled();

    service.save();

    expect(service.isDirty()).toBe(false);
    expect(api.settingsSet).toHaveBeenCalledTimes(1);
    const [key, value]: [string, string] = api.settingsSet.mock.calls[0] as [string, string];
    expect(key).toBe('theme');
    expect(
      JSON.parse(value) as { mode: string; primary: string; secondary: string },
    ).toMatchObject({
      mode: 'dark',
      primary: 'purple',
      secondary: secondaryHex('orange'),
      secondaryChrome: true,
      secondaryUi: true,
    });
  });

  it('persistă culorile personalizate (hex) și le citește la încărcare', async () => {
    systemMedia.matches = false;
    api.settingsGet.mockResolvedValue(null);
    await service.load();

    service.previewPrimary('#123456');
    service.previewSecondary('#abcdef');
    expect(service.primary()).toBe('#123456');
    expect(service.secondary()).toBe('#abcdef');
    expect(service.isDirty()).toBe(true);

    service.save();

    const [, value]: [string, string] = api.settingsSet.mock.calls[0] as [string, string];
    expect(
      JSON.parse(value) as { primary: string; secondary: string },
    ).toMatchObject({ primary: '#123456', secondary: '#abcdef' });

    // La reîncărcare, hex-urile sunt acceptate ca accents valide.
    api.settingsGet.mockResolvedValue(value);
    await service.load();
    expect(service.primary()).toBe('#123456');
    expect(service.secondary()).toBe('#abcdef');
  });

  it('ignoră valorile invalide la încărcare și revine la implicite', async () => {
    systemMedia.matches = false;
    api.settingsGet.mockResolvedValue(
      JSON.stringify({ mode: 'negru', primary: ' inex', secondary: '#zzz', radius: 'xx' }),
    );

    await service.load();

    expect(service.mode()).toBe('system');
    expect(service.primary()).toBe('blue');
    expect(service.secondary()).toBe(DEFAULT_SECONDARY);
    expect(service.radius()).toBe('md');
  });

  it('restoreDefaults aplică valorile implicite și le salvează sub cheia theme', async () => {
    systemMedia.matches = false;
    api.settingsGet.mockResolvedValue(
      JSON.stringify({ mode: 'dark', primary: 'red', secondary: 'pink', radius: 'lg' }),
    );
    await service.load();

    service.restoreDefaults();

    expect(service.mode()).toBe('system');
    expect(service.primary()).toBe('blue');
    expect(service.secondary()).toBe(DEFAULT_SECONDARY);
    expect(service.radius()).toBe('md');
    expect(service.isDirty()).toBe(false);
    expect(api.settingsSet).toHaveBeenCalledWith('theme', JSON.stringify(DEFAULTS));
  });

  it('reset revine la ultima configurație salvată', async () => {
    systemMedia.matches = false;
    api.settingsGet.mockResolvedValue(
      JSON.stringify({ mode: 'light', primary: 'blue', secondary: 'pink', radius: 'md' }),
    );
    await service.load();

    service.previewMode('dark');
    service.previewPrimary('red');
    service.previewSecondary('green');
    service.previewRadius('lg');
    expect(service.isDirty()).toBe(true);

    service.reset();

    expect(service.mode()).toBe('light');
    expect(service.primary()).toBe('blue');
    expect(service.secondary()).toBe(secondaryHex('pink'));
    expect(service.radius()).toBe('md');
    expect(service.isDirty()).toBe(false);
    expect(document.documentElement.classList.contains('wt-dark')).toBe(false);
  });

  it('acceptă o cheie veche de accent secundar fără a marca modificări', async () => {
    systemMedia.matches = false;
    api.settingsGet.mockResolvedValue(JSON.stringify({ secondary: 'teal' }));

    await service.load();

    expect(service.secondary()).toBe(secondaryHex('teal'));
    expect(service.secondaryChrome()).toBe(true);
    expect(service.secondaryUi()).toBe(true);
    expect(service.isDirty()).toBe(false);
  });

  it('apply setează --wt-secondary și clasele de domeniu', async () => {
    systemMedia.matches = false;
    api.settingsGet.mockResolvedValue(
      JSON.stringify({ secondary: '#abcdef', secondaryChrome: true, secondaryUi: true }),
    );

    await service.load();

    expect(document.documentElement.style.getPropertyValue('--wt-secondary')).toBe('#abcdef');
    expect(document.documentElement.classList.contains('wt-sec-chrome')).toBe(true);
    expect(document.documentElement.classList.contains('wt-sec-ui')).toBe(true);
  });

  it('previzualizarea unui domeniu secundar elimină doar clasa lui', async () => {
    systemMedia.matches = false;
    await service.load();

    service.previewSecondaryUi(false);

    expect(document.documentElement.classList.contains('wt-sec-ui')).toBe(false);
    expect(document.documentElement.classList.contains('wt-sec-chrome')).toBe(true);
    expect(service.isDirty()).toBe(true);
  });

  it('reset restaurează accentul secundar salvat și clasele de domeniu', async () => {
    systemMedia.matches = false;
    api.settingsGet.mockResolvedValue(
      JSON.stringify({
        secondary: secondaryHex('green'),
        secondaryChrome: false,
        secondaryUi: true,
      }),
    );
    await service.load();

    service.previewSecondary('#123456');
    service.previewSecondaryChrome(true);
    expect(document.documentElement.classList.contains('wt-sec-chrome')).toBe(true);
    expect(service.isDirty()).toBe(true);

    service.reset();

    expect(service.secondary()).toBe(secondaryHex('green'));
    expect(service.secondaryChrome()).toBe(false);
    expect(service.secondaryUi()).toBe(true);
    expect(document.documentElement.style.getPropertyValue('--wt-secondary')).toBe(
      secondaryHex('green'),
    );
    expect(document.documentElement.classList.contains('wt-sec-chrome')).toBe(false);
    expect(document.documentElement.classList.contains('wt-sec-ui')).toBe(true);
    expect(service.isDirty()).toBe(false);
  });
});