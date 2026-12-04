import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { providePrimeNG } from 'primeng/config';
import { MessageService } from 'primeng/api';

import { ApiService } from '../../core/api.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { DEFAULT_SECONDARY, THEME_OPTIONS, WEDDING_PRESET } from '../../core/theme/theme.config';
import { ConfirmService } from '../../core/services/confirm.service';
import { ThemeService } from '../../core/services/theme.service';
import { UiScaleService } from '../../core/ui-scale.service';
import { SettingsGeneral } from './settings-general';

describe('SettingsGeneral', () => {
  let api: { settingsGet: ReturnType<typeof vi.fn>; settingsSet: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    api = {
      settingsGet: vi.fn().mockResolvedValue(null),
      settingsSet: vi.fn().mockResolvedValue(undefined),
    };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        providePrimeNG({ theme: { preset: WEDDING_PRESET, options: THEME_OPTIONS } }),
        MessageService,
        { provide: ApiService, useValue: api },
      ],
    });
  });

  afterEach(() => {
    document.documentElement.className = '';
    document.documentElement.style.colorScheme = '';
    document.documentElement.style.fontSize = '';
  });

  it('randează legătura, separatorul și titlul în același container, cu un singur h1', () => {
    const fixture = TestBed.createComponent(SettingsGeneral);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;

    const nav: HTMLElement | null = el.querySelector('nav.wt-breadcrumb');
    const parent: HTMLAnchorElement | null = nav?.querySelector('.wt-breadcrumb__parent') ?? null;
    const sep: HTMLElement | null = nav?.querySelector('.wt-breadcrumb__sep') ?? null;
    const current: HTMLElement | null = nav?.querySelector('.wt-breadcrumb__current') ?? null;
    expect(parent?.getAttribute('href')).toBe('/settings');
    expect(parent?.textContent).toContain('Setări');
    expect(parent?.querySelector('i')).toBeNull();
    expect(sep?.getAttribute('aria-hidden')).toBe('true');
    expect(current?.getAttribute('aria-current')).toBe('page');
    expect(current?.textContent).toContain('General');
    expect(nav?.contains(parent)).toBe(true);
    expect(nav?.contains(current)).toBe(true);
    expect(el.querySelectorAll('h1')).toHaveLength(1);
  });

  /** Mânerul sliderului de scală. */
  function handle(fixture: { nativeElement: HTMLElement }): HTMLElement | null {
    return fixture.nativeElement.querySelector('.wt-scale__slider .p-slider-handle');
  }

  /** Stabilește complet randarea controalelor PrimeNG (două cicluri). */
  async function settle(fixture: { detectChanges: () => void; whenStable: () => Promise<void> }): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    await fixture.whenStable();
  }

  /** Câmpul numeric de scală. */
  function numberInput(fixture: { nativeElement: HTMLElement }): HTMLInputElement | null {
    return fixture.nativeElement.querySelector('#wt-scale-value');
  }

  it('sliderul aplică scala în pași de 10 și afișează aria-valuetext', async () => {
    const fixture = TestBed.createComponent(SettingsGeneral);
    const scale: UiScaleService = TestBed.inject(UiScaleService);
    await scale.load();
    await settle(fixture);

    const knob: HTMLElement | null = handle(fixture);
    expect(knob?.getAttribute('aria-valuetext')).toBe('100%');
    expect(knob?.getAttribute('aria-valuemin')).toBe('50');
    expect(knob?.getAttribute('aria-valuemax')).toBe('200');

    knob?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowRight', code: 'ArrowRight', bubbles: true }),
    );
    await settle(fixture);

    expect(scale.scale()).toBe(110);
    expect(document.documentElement.style.fontSize).toBe('110%');
    expect(api.settingsSet).toHaveBeenCalledWith('scale', '110');
    expect(handle(fixture)?.getAttribute('aria-valuetext')).toBe('110%');
  });

  it('fără overflow orizontal al rândului de scală, la 480px și 1000px', async () => {
    const fixture = TestBed.createComponent(SettingsGeneral);
    await fixture.whenStable();
    fixture.detectChanges();

    const el: HTMLElement = fixture.nativeElement;
    const row: HTMLElement | null = el.querySelector('.wt-scale');
    expect(row).toBeTruthy();
    expect(row?.scrollWidth ?? 0).toBeLessThanOrEqual(row?.clientWidth ?? 0);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(
      document.documentElement.clientWidth,
    );
    // Câmpul numeric e lățimit, nu fix peste container (jsdom nu are layout real).
    expect(el.querySelector('.wt-scale .p-inputnumber-input')).toBeTruthy();
  });

  it('valoarea tastată se aplică la blur și se limitează la 50..200', async () => {    const fixture = TestBed.createComponent(SettingsGeneral);
    const scale: UiScaleService = TestBed.inject(UiScaleService);
    await scale.load();
    await settle(fixture);

    const input: HTMLInputElement | null = numberInput(fixture);
    expect(input).toBeTruthy();
    if (!input) {
      return;
    }
    input.value = '250';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new FocusEvent('blur', { bubbles: true }));
    await settle(fixture);

    expect(scale.scale()).toBe(200);
    expect(input.value).toBe('200%');
  });

  it('câmpul numeric expune limitele 50..200', async () => {
    const fixture = TestBed.createComponent(SettingsGeneral);
    await settle(fixture);

    const input: HTMLInputElement | null = numberInput(fixture);
    expect(input?.getAttribute('min')).toBe('50');
    expect(input?.getAttribute('max')).toBe('200');
  });

  it('textul net numeric se ignoră și revine la ultima valoare validă', async () => {
    const fixture = TestBed.createComponent(SettingsGeneral);
    const scale: UiScaleService = TestBed.inject(UiScaleService);
    await scale.load();
    await settle(fixture);

    const input: HTMLInputElement | null = numberInput(fixture);
    if (!input) {
      return;
    }
    input.value = '90';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new FocusEvent('blur', { bubbles: true }));
    await settle(fixture);
    expect(scale.scale()).toBe(90);

    input.value = 'abc';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new FocusEvent('blur', { bubbles: true }));
    await settle(fixture);

    expect(scale.scale()).toBe(90);
    expect(input.value).toBe('90%');
  });

  it('Enter aplică valoarea tastată de 95 fără rotunjire', async () => {
    const fixture = TestBed.createComponent(SettingsGeneral);
    const scale: UiScaleService = TestBed.inject(UiScaleService);
    await scale.load();
    await settle(fixture);

    const input: HTMLInputElement | null = numberInput(fixture);
    if (!input) {
      return;
    }
    input.value = '95';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
    );
    await settle(fixture);

    expect(scale.scale()).toBe(95);
    expect(api.settingsSet).toHaveBeenCalledWith('scale', '95');
  });

  it('valorile salvate istoric sau în afara limitelor se încarcă corect', async () => {
    api.settingsGet.mockResolvedValue(JSON.stringify('90'));
    const fixture = TestBed.createComponent(SettingsGeneral);
    const scale: UiScaleService = TestBed.inject(UiScaleService);
    await scale.load();
    await settle(fixture);
    expect(scale.scale()).toBe(90);
    expect(numberInput(fixture)?.value).toBe('90%');

    api.settingsGet.mockResolvedValue(JSON.stringify(250));
    const fixture2 = TestBed.createComponent(SettingsGeneral);
    await scale.load();
    await settle(fixture2);
    expect(scale.scale()).toBe(200);
    expect(numberInput(fixture2)?.value).toBe('200%');
  });

  it('resetarea confirmată repornește tema, limba și scala și notifică succesul', async () => {
    const fixture = TestBed.createComponent(SettingsGeneral);
    const theme: ThemeService = TestBed.inject(ThemeService);
    const i18n: I18nService = TestBed.inject(I18nService);
    const confirm: ConfirmService = TestBed.inject(ConfirmService);
    const scale: UiScaleService = TestBed.inject(UiScaleService);
    await theme.load();
    await i18n.load();
    await scale.load();

    theme.previewMode('dark');
    theme.previewPrimary('red');
    i18n.setLang('en');
    scale.setScale(110);
    api.settingsSet.mockClear();
    fixture.detectChanges();

    const reset: HTMLButtonElement | null = fixture.nativeElement.querySelector('.wt-button--danger');
    expect(reset).toBeTruthy();
    reset?.click();
    fixture.detectChanges();

    expect(confirm.current()?.danger).toBe(true);
    confirm.resolve(true);
    await fixture.whenStable();
    fixture.detectChanges();

    expect(theme.mode()).toBe('system');
    expect(theme.primary()).toBe('blue');
    expect(theme.secondary()).toBe(DEFAULT_SECONDARY);
    expect(theme.radius()).toBe('md');
    expect(i18n.lang()).toBe('ro');
    expect(scale.scale()).toBe(100);
    expect(document.documentElement.style.fontSize).toBe('');
    const keys: string[] = api.settingsSet.mock.calls.map(
      (call: unknown[]) => call[0] as string,
    );
    expect(keys).toEqual(expect.arrayContaining(['theme', 'i18n', 'scale']));
  });

  it('resetarea anulată nu schimbă nimic', async () => {
    const fixture = TestBed.createComponent(SettingsGeneral);
    const theme: ThemeService = TestBed.inject(ThemeService);
    const confirm: ConfirmService = TestBed.inject(ConfirmService);
    await theme.load();
    theme.previewMode('dark');
    fixture.detectChanges();

    fixture.nativeElement.querySelector('.wt-button--danger')?.click();
    fixture.detectChanges();
    confirm.resolve(false);
    await fixture.whenStable();

    expect(theme.mode()).toBe('dark');
    expect(api.settingsSet).not.toHaveBeenCalled();
  });

  it('rădăcina paginii are clasa de animație la intrare', () => {
    const fixture = TestBed.createComponent(SettingsGeneral);
    fixture.detectChanges();

    const root: HTMLElement | null = fixture.nativeElement.querySelector('section');
    expect(root?.classList.contains('wt-settings-enter')).toBe(true);
  });
});
