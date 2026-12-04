import { Component, input } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { providePrimeNG } from 'primeng/config';
import { InputText } from 'primeng/inputtext';

import { WEDDING_PRESET, THEME_OPTIONS } from '../../../core/theme/theme.config';
import { Field } from './field';

@Component({
  imports: [Field, InputText],
  template: `
    <wt-field label="Nume" forId="wt-test-name" [hint]="hint()">
      <input id="wt-test-name" type="text" pInputText />
    </wt-field>
  `,
})
class TestHost {
  readonly hint = input<string>('');
}

@Component({
  imports: [Field, InputText],
  template: `
    <wt-field label="Note" forId="wt-test-notes" variant="stacked">
      <textarea id="wt-test-notes"></textarea>
    </wt-field>
  `,
})
class StackedHost {}

describe('Field', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        providePrimeNG({ theme: { preset: WEDDING_PRESET, options: THEME_OPTIONS } }),
      ],
    });
  });

  function render<H>(type: new () => H): ComponentFixture<H> {
    const fixture: ComponentFixture<H> = TestBed.createComponent(type);
    fixture.detectChanges();
    return fixture;
  }

  it('afișează eticheta și o leagă prin `for` de identificatorul primit', () => {
    const fixture = render(TestHost);
    const label: HTMLElement = fixture.debugElement.query(By.css('label')).nativeElement;

    expect(label.textContent?.trim()).toBe('Nume');
    expect(label.getAttribute('for')).toBe('wt-test-name');
  });

  it('implicit folosește p-floatlabel în varianta over, cu conținut proiectat', () => {
    const fixture = render(TestHost);
    const wrapper: HTMLElement = fixture.debugElement.query(By.css('.p-floatlabel')).nativeElement;

    expect(wrapper.classList).toContain('p-floatlabel-over');
    expect(wrapper.querySelector('input#wt-test-name')).not.toBeNull();
  });

  it('varianta stacked pune eticheta înaintea controlului, fără p-floatlabel', () => {
    const fixture = render(StackedHost);
    const native: HTMLElement = fixture.nativeElement;
    const label = native.querySelector('label.wt-field__label') as HTMLLabelElement;
    const float = native.querySelector('.p-floatlabel');

    expect(label).not.toBeNull();
    expect(label.textContent?.trim()).toBe('Note');
    expect(label.getAttribute('for')).toBe('wt-test-notes');
    expect(float).toBeNull();
    const control = native.querySelector('#wt-test-notes') as HTMLElement;
    expect(control).not.toBeNull();
    expect(
      label.compareDocumentPosition(control) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect((native.querySelector('wt-field') as HTMLElement).classList).toContain('wt-field--stacked');
  });

  it('varianta over nu poartă clasa stacked, ca să primească spațiul rezervat etichetei', () => {
    const fixture = render(TestHost);
    const host: HTMLElement = fixture.nativeElement.querySelector('wt-field') as HTMLElement;
    expect(host.classList).not.toContain('wt-field--stacked');
    expect(host.classList).toContain('wt-field');
  });

  it('afișează hintul doar când este nevid', () => {
    const fixture = render(TestHost);
    expect(fixture.debugElement.query(By.css('.wt-field__hint'))).toBeNull();

    fixture.componentRef.setInput('hint', 'Numele complet al invitatului.');
    fixture.detectChanges();

    const hint: HTMLElement = fixture.debugElement.query(By.css('.wt-field__hint')).nativeElement;
    expect(hint.textContent?.trim()).toBe('Numele complet al invitatului.');
  });
});
