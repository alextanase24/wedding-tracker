import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { ApiService } from '../api.service';
import { ModulePlaceholder } from '../../shared/ui/module-placeholder/module-placeholder';
import { I18nService } from './i18n.service';
import { RO } from './ro';
import { EN } from './en';

interface ApiMock {
  settingsGet: ReturnType<typeof vi.fn>;
  settingsSet: ReturnType<typeof vi.fn>;
}

describe('I18nService', () => {
  let api: ApiMock;

  beforeEach(() => {
    api = {
      settingsGet: vi.fn().mockResolvedValue(null),
      settingsSet: vi.fn().mockResolvedValue(undefined),
    };
    TestBed.configureTestingModule({
      providers: [{ provide: ApiService, useValue: api }, provideRouter([])],
    });
  });

  it('pornește implicit pe română, cu dicționarul RO', () => {
    const service: I18nService = TestBed.inject(I18nService);
    expect(service.lang()).toBe('ro');
    expect(service.dict().nav.dashboard).toBe(RO.nav.dashboard);
    expect(service.locale()).toBe('ro-RO');
  });

  it('setLang schimbă dicționarul și persistă sub cheia `i18n`', () => {
    const service: I18nService = TestBed.inject(I18nService);

    service.setLang('en');

    expect(service.lang()).toBe('en');
    expect(service.dict().nav.dashboard).toBe(EN.nav.dashboard);
    expect(service.locale()).toBe('en-GB');
    expect(api.settingsSet).toHaveBeenCalledWith('i18n', '"en"');
  });

  it('persistă limba și o reîncarcă la pornire (round-trip prin setări)', async () => {
    let stored: string | null = null;
    api.settingsGet.mockImplementation(() => Promise.resolve(stored));
    api.settingsSet.mockImplementation((_key: string, value: string) => {
      stored = value;
      return Promise.resolve(undefined);
    });

    TestBed.inject(I18nService).setLang('en');

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [{ provide: ApiService, useValue: api }, provideRouter([])],
    });
    const reloaded: I18nService = TestBed.inject(I18nService);
    await reloaded.load();

    expect(api.settingsGet).toHaveBeenCalledWith('i18n');
    expect(reloaded.lang()).toBe('en');
    expect(reloaded.dict().nav.guests).toBe(EN.nav.guests);
  });

  it('la eșecul citirii rămâne pe română, fără eroare', async () => {
    api.settingsGet.mockRejectedValue(new Error('indisponibil'));
    const service: I18nService = TestBed.inject(I18nService);

    await expect(service.load()).resolves.toBeUndefined();

    expect(service.lang()).toBe('ro');
  });

  it('schimbă textul randat al unei componente la comutarea limbii', () => {
    const fixture = TestBed.createComponent(ModulePlaceholder);
    fixture.componentRef.setInput('titleKey', 'nav.dashboard');
    fixture.detectChanges();
    const title = (): string =>
      fixture.nativeElement.querySelector('.wt-module__title')?.textContent?.trim() ?? '';

    expect(title()).toBe('Panou');
    TestBed.inject(I18nService).setLang('en');
    fixture.detectChanges();

    expect(title()).toBe('Dashboard');
  });
});
