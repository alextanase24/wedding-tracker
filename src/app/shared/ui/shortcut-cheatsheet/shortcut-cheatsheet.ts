import { ChangeDetectionStrategy, Component, inject } from '@angular/core';

import { ShortcutService } from '../../../core/services/shortcut.service';

/**
 * Conținutul foii de scurtături de tastatură, deschisă cu tasta `?`.
 * Lista este generată din `ShortcutService`, deci etichetele urmează platforma.
 */
@Component({
  selector: 'app-shortcut-cheatsheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <dl class="wt-cheatsheet">
      @for (entry of shortcuts.entries(); track entry.id) {
        <div class="wt-cheatsheet__row">
          <dt>{{ entry.description }}</dt>
          <dd><kbd class="wt-kbd">{{ entry.keys }}</kbd></dd>
        </div>
      }
    </dl>
  `,
})
export class ShortcutCheatsheet {
  protected readonly shortcuts: ShortcutService = inject(ShortcutService);
}
