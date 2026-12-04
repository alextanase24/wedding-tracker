import { OnDestroy, computed, inject, Injectable, Signal, signal } from '@angular/core';

import { I18nService } from '../i18n/i18n.service';

/** Sistemul de operare folosit pentru etichetarea scurtăturilor. */
export type ShortcutPlatform = 'macos' | 'windows' | 'linux';

/** O legătură de tastatură, independentă de sistemul de operare. */
export interface ShortcutBinding {
  /** Tasta apăsată, comparată fără majuscule. */
  readonly key: string;
  /** Modificatorul principal: Cmd pe macOS, Ctrl pe Windows/Linux. */
  readonly mod?: boolean;
  /** Cere apăsarea tastei Shift. */
  readonly shift?: boolean;
  /** Cere apăsarea tastei Alt. */
  readonly alt?: boolean;
}

/** Opțiunile unei înregistrări de scurtătură. */
export interface ShortcutOptions {
  /** Dacă `true`, scurtătura răspunde și în interiorul câmpurilor de text. */
  readonly allowInInput?: boolean;
}

/** Scurtăturile globale ale aplicației. */
export const SHORTCUTS = {
  palette: { key: 'k', mod: true },
  newItem: { key: 'n', mod: true },
  search: { key: 'f', mod: true },
  settings: { key: ',', mod: true },
  cheatsheet: { key: '?' },
} as const satisfies Record<string, ShortcutBinding>;

/** Numărul maxim de module accesibile cu `mod+1..9`. */
export const GOTO_COUNT = 9;

/** Construiește legătura pentru modulul de pe poziția dată (1..9). */
export function gotoBinding(index: number): ShortcutBinding {
  return { key: String(index), mod: true };
}

/** O linie din foaia de scurtături afișată utilizatorului. */
export interface ShortcutEntry {
  /** Identificator stabil pentru `track`. */
  readonly id: string;
  /** Combinația formatată pentru sistemul curent. */
  readonly keys: string;
  /** Descrierea în română a acțiunii. */
  readonly description: string;
}

/** Detectează platforma din șirul `userAgent`. */
export function platformFromUserAgent(userAgent: string): ShortcutPlatform {
  const source: string = userAgent.toLowerCase();
  if (source.includes('mac')) {
    return 'macos';
  }
  if (source.includes('win')) {
    return 'windows';
  }
  return 'linux';
}

/**
 * Abstractizează modificatorul principal al platformei, afișarea scurtăturilor
 * și distribuirea tastelor către ascultătorii înregistrați.
 */
@Injectable({ providedIn: 'root' })
export class ShortcutService implements OnDestroy {
  private readonly i18n: I18nService = inject(I18nService);
  private readonly currentPlatform: Signal<ShortcutPlatform> = signal(
    this.detectPlatform(),
  ).asReadonly();

  /** Platforma detectată, folosită pentru etichete. */
  readonly platform: Signal<ShortcutPlatform> = this.currentPlatform;

  /** Eticheta modificatorului principal: `⌘` sau `Ctrl`. */
  readonly modLabel: Signal<string> = computed(() =>
    this.currentPlatform() === 'macos' ? '⌘' : 'Ctrl',
  );

  /** Scurtătura pentru paleta de comenzi. */
  readonly paletteLabel: Signal<string> = computed(() => this.label(SHORTCUTS.palette));

  /** Scurtătura pentru foaia de scurtături. */
  readonly cheatsheetLabel: Signal<string> = computed(() => this.label(SHORTCUTS.cheatsheet));

  /** Rândurile din foaia de scurtături, cu etichete per platformă. */
  readonly entries: Signal<readonly ShortcutEntry[]> = computed(() => {
    const mod: string = this.modLabel();
    const text = this.i18n.dict().shortcuts;
    return [
      { id: 'palette', keys: this.paletteLabel(), description: text.palette },
      { id: 'newItem', keys: this.label(SHORTCUTS.newItem), description: text.newItem },
      { id: 'search', keys: this.label(SHORTCUTS.search), description: text.search },
      { id: 'settings', keys: this.label(SHORTCUTS.settings), description: text.settings },
      {
        id: 'goto',
        keys: this.currentPlatform() === 'macos' ? `${mod}1–9` : `${mod}+1..9`,
        description: text.goto,
      },
      { id: 'save', keys: this.label({ key: 's', mod: true }), description: text.save },
      { id: 'cheatsheet', keys: this.cheatsheetLabel(), description: text.cheatsheet },
      { id: 'close', keys: 'Esc', description: text.closeDialog },
    ];
  });

  private readonly handlers: { binding: ShortcutBinding; handler: (event: KeyboardEvent) => void; allowInInput: boolean }[] = [];
  private listening = false;
  private readonly onKeydown = (event: KeyboardEvent): void => this.dispatch(event);

  /** Formatează o legătură pentru afișare (ex. `⌘K` sau `Ctrl+K`). */
  label(binding: ShortcutBinding, platform: ShortcutPlatform = this.currentPlatform()): string {
    const parts: string[] = [];
    if (binding.mod === true) {
      parts.push(platform === 'macos' ? '⌘' : 'Ctrl');
    }
    if (binding.alt === true) {
      parts.push(platform === 'macos' ? '⌥' : 'Alt');
    }
    if (binding.shift === true) {
      parts.push(platform === 'macos' ? '⇧' : 'Shift');
    }
    parts.push(binding.key.toUpperCase());
    return platform === 'macos' ? parts.join('') : parts.join('+');
  }

  /** Valoarea pentru atributul `aria-keyshortcuts`. */
  ariaKeyshortcuts(binding: ShortcutBinding, platform: ShortcutPlatform = this.currentPlatform()): string {
    const parts: string[] = [];
    if (binding.mod === true) {
      parts.push(platform === 'macos' ? 'Meta' : 'Control');
    }
    if (binding.alt === true) {
      parts.push('Alt');
    }
    if (binding.shift === true) {
      parts.push('Shift');
    }
    parts.push(binding.key.toUpperCase());
    return parts.join('+');
  }

  /** Verifică dacă evenimentul de tastatură corespunde legăturii date. */
  matches(
    event: KeyboardEvent,
    binding: ShortcutBinding,
    platform: ShortcutPlatform = this.currentPlatform(),
  ): boolean {
    const primaryPressed: boolean = platform === 'macos' ? event.metaKey : event.ctrlKey;
    const modMatches: boolean = binding.mod === true ? primaryPressed : !primaryPressed;

    return (
      event.key.toLowerCase() === binding.key.toLowerCase() &&
      modMatches &&
      event.altKey === (binding.alt === true) &&
      (binding.shift === undefined || event.shiftKey === binding.shift)
    );
  }

  /**
   * Înregistrează un ascultător pentru o legătură.
   * Întoarce o funcție care anulează înregistrarea.
   */
  register(
    binding: ShortcutBinding,
    handler: (event: KeyboardEvent) => void,
    options: ShortcutOptions = {},
  ): () => void {
    const entry = { binding, handler, allowInInput: options.allowInInput === true };
    this.handlers.push(entry);
    return () => {
      const index: number = this.handlers.indexOf(entry);
      if (index >= 0) {
        this.handlers.splice(index, 1);
      }
    };
  }

  /** Scoate ascultătorul global de tastatură și golește înregistrările la distrugere. */
  ngOnDestroy(): void {
    document.removeEventListener('keydown', this.onKeydown);
    this.listening = false;
    this.handlers.length = 0;
  }

  /** Instalează ascultătorul global de tastatură (o singură dată). */
  start(): void {
    if (this.listening) {
      return;
    }
    this.listening = true;
    document.addEventListener('keydown', this.onKeydown);
  }

  private dispatch(event: KeyboardEvent): void {
    if (event.defaultPrevented) {
      return;
    }

    const typing: boolean = this.isEditableTarget(event.target);
    for (const entry of this.handlers) {
      if (typing && !entry.allowInInput) {
        continue;
      }
      if (this.matches(event, entry.binding)) {
        event.preventDefault();
        entry.handler(event);
        return;
      }
    }
  }

  private isEditableTarget(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) {
      return false;
    }
    const tag: string = target.tagName;
    return (
      tag === 'INPUT' ||
      tag === 'TEXTAREA' ||
      tag === 'SELECT' ||
      target.isContentEditable
    );
  }

  private detectPlatform(): ShortcutPlatform {
    return platformFromUserAgent(`${navigator.userAgent} ${navigator.platform}`);
  }
}