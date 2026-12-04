import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormControl, ReactiveFormsModule } from '@angular/forms';

import { MoneyInput } from './money-input';

/** Gazda de test: câmpul legat la un formular reactiv. */
@Component({
  imports: [MoneyInput, ReactiveFormsModule],
  template: `<wt-money-input ariaLabel="Sumă" [formControl]="control" />`,
})
class TestHost {
  readonly control = new FormControl<number | null>(null);
}

describe('MoneyInput', () => {
  let fixture: ComponentFixture<TestHost>;
  let host: TestHost;
  let field: HTMLInputElement;

  /** Scrie textul în câmp, ca o tastare reală, și așteaptă sincronizarea. */
  async function type(text: string): Promise<void> {
    field.value = text;
    field.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
    await fixture.whenStable();
  }

  /** Declanșează blur sau Enter și așteaptă sincronizarea vederii. */
  async function commit(event: Event = new Event('blur')): Promise<void> {
    field.dispatchEvent(event);
    fixture.detectChanges();
    await fixture.whenStable();
  }

  beforeEach(() => {
    TestBed.configureTestingModule({});
    fixture = TestBed.createComponent(TestHost);
    host = fixture.componentInstance;
    fixture.detectChanges();
    field = fixture.nativeElement.querySelector('input') as HTMLInputElement;
  });

  it('afișează aria-label, inputmode zecimal și maxlength', () => {
    expect(field.getAttribute('aria-label')).toBe('Sumă');
    expect(field.getAttribute('inputmode')).toBe('decimal');
    expect(field.getAttribute('maxlength')).toBe('15');
  });

  it('publică valoarea în subunități la blur, formatată', async () => {
    await type('12.500,50');
    expect(host.control.value).toBeNull();
    await commit();

    expect(host.control.value).toBe(1250050);
    expect(field.value).toBe('12.500,50');
  });

  it('publică valoarea la Enter și împiedică trimiterea formularului', async () => {
    await type('12500.5');
    const event: KeyboardEvent = new KeyboardEvent('keydown', {
      key: 'Enter',
      bubbles: true,
      cancelable: true,
    });
    await commit(event);

    expect(host.control.value).toBe(1250050);
    expect(event.defaultPrevented).toBe(true);
  });

  it('respinge textul invalid și revine la ultima valoare validă', async () => {
    await type('12,50');
    await commit();
    await type('abc');
    await commit();

    expect(host.control.value).toBe(1250);
    expect(field.value).toBe('12,50');
  });

  it('nu publică nimic pentru o valoare invalidă fără istoric', async () => {
    await type('-5');
    await commit();

    expect(host.control.value).toBeNull();
    expect(field.value).toBe('0,00');
  });

  it('preia valoarea din formular și o afișează formatată', async () => {
    host.control.setValue(1250050);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(field.value).toBe('12.500,50');
  });

  it('nu publică la tastare, doar la blur sau Enter', async () => {
    await type('10');
    expect(host.control.value).toBeNull();

    await commit();
    expect(host.control.value).toBe(1000);
  });

  it('respinge zecimalele peste două cifre fără a publica', async () => {
    await type('12,345');
    await commit();

    expect(host.control.value).toBeNull();
    expect(field.value).toBe('0,00');
  });
});
