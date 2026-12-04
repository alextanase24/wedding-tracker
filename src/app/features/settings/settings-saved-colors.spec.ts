import { ComponentFixture, TestBed } from '@angular/core/testing';
import { providePrimeNG } from 'primeng/config';

import { SavedColor } from '../../core/services/saved-colors.service';
import { THEME_OPTIONS, WEDDING_PRESET } from '../../core/theme/theme.config';
import { SettingsSavedColors } from './settings-saved-colors';

/** Testele listei de culori salvate pentru un rol de accent. */
describe('SettingsSavedColors', () => {
  let fixture: ComponentFixture<SettingsSavedColors>;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [providePrimeNG({ theme: { preset: WEDDING_PRESET, options: THEME_OPTIONS } })],
    });
    fixture = TestBed.createComponent(SettingsSavedColors);
  });

  /** Montează componenta cu intrările date. */
  function render(colors: readonly SavedColor[], isFull: boolean, activeValue: string): void {
    fixture.componentRef.setInput('colors', colors);
    fixture.componentRef.setInput('isFull', isFull);
    fixture.componentRef.setInput('activeValue', activeValue);
    fixture.detectChanges();
  }

  it('randează mostrele salvate și marchează culoarea activă', () => {
    render(
      [
        { name: 'Mov', value: '#aabbcc' },
        { name: 'Verde', value: '#00ff00' },
      ],
      false,
      '#aabbcc',
    );

    const swatches: HTMLButtonElement[] = Array.from(
      fixture.nativeElement.querySelectorAll('.wt-swatch--saved'),
    );
    expect(swatches.length).toBe(2);
    expect(swatches[0].getAttribute('aria-label')).toBe('Mov');
    expect(swatches[0].classList.contains('is-active')).toBe(true);
    expect(swatches[0].getAttribute('aria-pressed')).toBe('true');
    expect(swatches[1].classList.contains('is-active')).toBe(false);
  });

  it('fără culori afișează mesajul gol', () => {
    render([], false, '');

    const empty: HTMLElement | null = fixture.nativeElement.querySelector('.wt-saved__empty');
    expect(empty?.textContent?.trim()).toBe('Nu ai salvat încă nicio culoare personalizată.');
    expect(fixture.nativeElement.querySelector('.wt-saved__list')).toBeNull();
  });

  it('la limită dezactivează adăugarea și arată indicația', () => {
    render([{ name: 'Mov', value: '#aabbcc' }], true, '');

    const add: HTMLButtonElement = fixture.nativeElement.querySelector('.wt-saved__add');
    expect(add.disabled).toBe(true);
    expect(fixture.nativeElement.textContent).toContain('Maxim 20 de culori');
  });

  it('emite previzualizarea, eliminarea și cererea de adăugare', () => {
    render([{ name: 'Mov', value: '#aabbcc' }], false, '#aabbcc');

    const previews: string[] = [];
    const removals: string[] = [];
    let addRequests: number = 0;
    fixture.componentInstance.preview.subscribe((value: string) => previews.push(value));
    fixture.componentInstance.remove.subscribe((value: string) => removals.push(value));
    fixture.componentInstance.addRequest.subscribe(() => (addRequests += 1));

    (fixture.nativeElement.querySelector('.wt-swatch--saved') as HTMLButtonElement).click();
    const remove: HTMLButtonElement = fixture.nativeElement.querySelector('.wt-saved__remove');
    expect(remove.getAttribute('aria-label')).toBe('Elimină culoarea Mov');
    remove.click();
    (fixture.nativeElement.querySelector('.wt-saved__add') as HTMLButtonElement).click();

    expect(previews).toEqual(['#aabbcc']);
    expect(removals).toEqual(['#aabbcc']);
    expect(addRequests).toBe(1);
  });
});
