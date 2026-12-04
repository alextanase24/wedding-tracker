import { ChangeDetectionStrategy, Component, forwardRef, input, signal } from '@angular/core';
import { ControlValueAccessor, FormsModule, NG_VALUE_ACCESSOR } from '@angular/forms';
import { InputText } from 'primeng/inputtext';

import { formatMoneyInput, parseMoney } from '../../util/money.util';

/**
 * Câmp numeric pentru sume: text cu tastatură zecimală, fără monedă în valoare.
 * Valoarea este în subunități; se publică la blur sau Enter, iar textul invalid
 * revine la ultima valoare validă.
 */
@Component({
  selector: 'wt-money-input',
  imports: [FormsModule, InputText],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './money-input.css',
  providers: [
    { provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => MoneyInput), multi: true },
  ],
  template: `
    <input
      #field
      class="wt-money-input__field"
      type="text"
      inputmode="decimal"
      pInputText
      [attr.aria-label]="ariaLabel()"
      [attr.maxlength]="maxlength()"
      [disabled]="disabled()"
      [ngModel]="draft()"
      (ngModelChange)="onInput($event)"
      (blur)="commit()"
      (keydown.enter)="commit($event)"
    />
  `,
})
export class MoneyInput implements ControlValueAccessor {
  /** Eticheta accesibilă a câmpului. */
  readonly ariaLabel = input<string>('');

  /** Numărul maxim de caractere acceptate. */
  readonly maxlength = input<number>(15);

  /** `true` când câmpul este dezactivat. */
  readonly disabled = signal<boolean>(false);

  /** Valoarea curentă, în subunități; `null` cât timp câmpul e gol. */
  readonly value = signal<number | null>(null);

  /** Textul afișat în câmp. */
  readonly draft = signal<string>('');

  private onChange: (value: number | null) => void = () => undefined;
  private onTouched: () => void = () => undefined;

  /** Primește textul tastat și îl păstrează ca schiță. */
  onInput(text: string): void {
    this.draft.set(text);
  }

  /** Publică valoarea la blur sau Enter; textul invalid revine la valoarea anterioară. */
  commit(event?: Event): void {
    event?.preventDefault();
    const parsed = parseMoney(this.draft());
    if (!parsed.ok) {
      this.draft.set(formatMoneyInput(this.value() ?? 0, null));
      this.onTouched();
      return;
    }
    this.value.set(parsed.subunits);
    this.draft.set(formatMoneyInput(parsed.subunits, null));
    this.onChange(parsed.subunits);
    this.onTouched();
  }

  /** Primește valoarea din formular și rescrie textul afișat. */
  writeValue(value: number | null): void {
    const safe: number | null = typeof value === 'number' && Number.isFinite(value) ? value : null;
    this.value.set(safe);
    this.draft.set(formatMoneyInput(safe ?? 0, null));
  }

  /** Înregistrează notificarea de modificare a formularului. */
  registerOnChange(onChange: (value: number | null) => void): void {
    this.onChange = onChange;
  }

  /** Înregistrează notificarea de atingere a câmpului. */
  registerOnTouched(onTouched: () => void): void {
    this.onTouched = onTouched;
  }

  /** Dezactivează sau reactivează câmpul, conform formularului. */
  setDisabledState(isDisabled: boolean): void {
    this.disabled.set(isDisabled);
  }
}
