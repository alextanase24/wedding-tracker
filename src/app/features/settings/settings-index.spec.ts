import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { SettingsIndex } from './settings-index';

describe('SettingsIndex', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideRouter([])],
    });
  });

  it('randează cele șase sub-pagini ca legături navigabile', () => {
    const fixture = TestBed.createComponent(SettingsIndex);
    fixture.detectChanges();

    const cards: HTMLElement[] = Array.from(
      fixture.nativeElement.querySelectorAll('a.wt-settings__card'),
    );
    expect(cards.map((card) => card.getAttribute('href'))).toEqual([
      '/settings/general',
      '/settings/appearance',
      '/settings/language',
      '/settings/date',
      '/settings/nomenclatures',
      '/settings/connection',
    ]);
    expect(cards.map((card) => card.textContent ?? '')).toEqual([
      expect.stringContaining('General'),
      expect.stringContaining('Aspect'),
      expect.stringContaining('Limbă'),
      expect.stringContaining('Date'),
      expect.stringContaining('Nomenclatoare'),
      expect.stringContaining('Conexiune'),
    ]);
  });

  it('fiecare card are pictogramă și descriere pe o linie', () => {
    const fixture = TestBed.createComponent(SettingsIndex);
    fixture.detectChanges();

    const card: HTMLElement | null = fixture.nativeElement.querySelector('.wt-settings__card');
    expect(card?.querySelector('.wt-settings__card-icon i')).toBeTruthy();
    expect(card?.querySelector('.wt-settings__card-desc')?.textContent?.length).toBeGreaterThan(10);
  });

  it('indexul are un singur titlu „Setări”, fără parcurs sau separator', () => {
    const fixture = TestBed.createComponent(SettingsIndex);
    fixture.detectChanges();

    const el: HTMLElement = fixture.nativeElement;
    const h1s: HTMLElement[] = Array.from(el.querySelectorAll('h1'));
    expect(h1s).toHaveLength(1);
    expect(h1s[0]?.textContent).toContain('Setări');
    expect(h1s[0]?.hasAttribute('aria-current')).toBe(false);
    expect(el.querySelector('nav.wt-breadcrumb')).toBeNull();
    expect(el.querySelector('.wt-breadcrumb__sep')).toBeNull();
  });

  it('rădăcina paginii are clasa de animație la intrare', () => {
    const fixture = TestBed.createComponent(SettingsIndex);
    fixture.detectChanges();

    const root: HTMLElement | null = fixture.nativeElement.querySelector('section');
    expect(root?.classList.contains('wt-settings-enter')).toBe(true);
  });
});
