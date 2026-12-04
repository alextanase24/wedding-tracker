import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { FloatLabel } from 'primeng/floatlabel';

export type FieldVariant = 'over' | 'stacked';

@Component({
  selector: 'wt-field',
  imports: [FloatLabel, NgTemplateOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'wt-field', '[class.wt-field--stacked]': "variant() === 'stacked'" },
  styleUrl: './field.css',
  template: `
    <ng-template #projected><ng-content /></ng-template>
    @if (variant() === 'stacked') {
      <label class="wt-field__label" [for]="forId()">{{ label() }}</label>
      <ng-container [ngTemplateOutlet]="projected" />
    } @else {
      <p-floatlabel variant="over" class="wt-field__float">
        <ng-container [ngTemplateOutlet]="projected" />
        <label [for]="forId()">{{ label() }}</label>
      </p-floatlabel>
    }
    @if (hint()) {
      <p class="wt-field__hint">{{ hint() }}</p>
    }
  `,
})
export class Field {
  readonly label = input.required<string>();
  readonly forId = input.required<string>();
  readonly hint = input<string>('');
  readonly variant = input<FieldVariant>('over');
}
