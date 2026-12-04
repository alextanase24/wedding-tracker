import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { ApiService } from '../../core/api.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { SettingsLanguage } from './settings-language';

describe('SettingsLanguage', () => {
  let api: { settingsGet: ReturnType<typeof vi.fn>; settingsSet: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    api = {
      settingsGet: vi.fn().mockResolvedValue(null),
      settingsSet: vi.fn().mockResolvedValue(undefined),
    };
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: ApiService, useValue: api }],
    });
  });

  it('randează parcursul cu legătura spre index și pagina curentă', () => {
    const fixture = TestBed.createComponent(SettingsLanguage);
    fixture.detectChanges();

    const parent: HTMLAnchorElement | null = fixture.nativeElement.querySelector(
      'nav.wt-breadcrumb .wt-breadcrumb__parent',
    );
    expect(parent?.getAttribute('href')).toBe('/settings');
    expect(fixture.nativeElement.querySelector('[aria-current="page"]')?.textContent).toContain(
      'Limbă',
    );
  });

  it('arată limba activă și comută dicționarul imediat, fără buton de salvare', () => {
    const fixture = TestBed.createComponent(SettingsLanguage);
    const i18n: I18nService = TestBed.inject(I18nService);
    fixture.detectChanges();

    const buttons: HTMLElement[] = Array.from(
      fixture.nativeElement.querySelectorAll('.wt-segmented__item'),
    );
    expect(buttons).toHaveLength(2);
    expect(
      fixture.nativeElement.querySelector('.wt-segmented__item.is-active')?.textContent,
    ).toContain('Română');

    buttons[1]?.click();
    fixture.detectChanges();

    expect(i18n.lang()).toBe('en');
    expect(api.settingsSet).toHaveBeenCalledWith('i18n', '"en"');
    expect(
      fixture.nativeElement.querySelector('h1.wt-breadcrumb__current')?.textContent,
    ).toContain('Language');
    expect(fixture.nativeElement.querySelectorAll('h1')).toHaveLength(1);
    expect(
      fixture.nativeElement.querySelector('.wt-segmented__item.is-active')?.textContent,
    ).toContain('English');
  });

  it('rădăcina paginii are clasa de animație la intrare', () => {
    const fixture = TestBed.createComponent(SettingsLanguage);
    fixture.detectChanges();

    const root: HTMLElement | null = fixture.nativeElement.querySelector('section');
    expect(root?.classList.contains('wt-settings-enter')).toBe(true);
  });
});
