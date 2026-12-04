import { EN } from './en';
import { RO } from './ro';
import { navModules, NAV_MODULES, settingsModule } from '../nav';

/** Toate căile de chei frunzarii, ca `settings.theme.accents.blue`. */
function keyPaths(value: unknown, prefix = ''): string[] {
  if (typeof value !== 'object' || value === null) {
    return [prefix];
  }
  return Object.entries(value as Record<string, unknown>).flatMap(([key, child]) =>
    keyPaths(child, prefix ? `${prefix}.${key}` : key),
  );
}

describe('paritatea cheilor RO/EN', () => {
  it('EN are toate cheile lui RO', () => {
    const ro = keyPaths(RO);
    const en = keyPaths(EN);
    const missing: string[] = ro.filter((key: string) => !en.includes(key));
    expect(missing).toEqual([]);
  });

  it('RO nu are chei în plus față de EN', () => {
    const ro = keyPaths(RO);
    const en = keyPaths(EN);
    const extra: string[] = en.filter((key: string) => !ro.includes(key));
    expect(extra).toEqual([]);
  });
});

describe('navModules', () => {
  it('păstrează ordinea și id-urile din NAV_MODULES', () => {
    expect(navModules(RO).map((item) => item.id)).toEqual(NAV_MODULES.map((item) => item.id));
  });

  it('etichetele urmează dicționarul activ', () => {
    expect(navModules(EN).map((item) => item.label)).toEqual(
      NAV_MODULES.map((item) => EN.nav[item.id]),
    );
    expect(settingsModule(EN).label).toBe(EN.nav.settings);
  });
});
