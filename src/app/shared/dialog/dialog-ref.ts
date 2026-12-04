import { Signal, inject, signal } from '@angular/core';
import { take } from 'rxjs';
import { DynamicDialogConfig } from 'primeng/dynamicdialog';
import type { DynamicDialogRef } from 'primeng/dynamicdialog';

import { ShortcutService } from '../../core/services/shortcut.service';
import { UnsavedChangesService } from '../../core/services/unsaved-changes.service';

/** Configurația unui dialog deschis prin `DialogService`. */
export interface DialogConfig<TData = unknown> {
  /** Titlul foii, folosit și ca etichetă ARIA. */
  readonly heading: string;
  /** Text descriptiv opțional afișat sub titlu. */
  readonly description?: string;
  /** Date injectate în componenta de conținut prin `injectDialogData()`. */
  readonly data?: TData;
  /** `true` (implicit): mod+S/Enter = save, Esc/X trec prin garda de modificări nesalvate. */
  readonly form?: boolean;
  /** Permite instanțe simultane ale aceleiași componente; implicit `false` (a doua `open()` întoarce `null`). */
  readonly duplicate?: boolean;
  /** Clasa CSS pe rădăcina p-dialog; implicit `wt-sheet`. */
  readonly styleClass?: string;
}

/** Contractul conținutului cu formular: validarea, persistența și decizia de închidere stau aici. */
export interface FormDialog {
  /** Validează și salvează; închide DOAR la submit valid (prin `DialogRef.close`). */
  submit(): void | Promise<void>;
  /** `true` cât timp formularul permite salvarea; formele fără validare locală nu îl declară. */
  readonly valid?: Signal<boolean>;
}

/** Configurația internă purtată prin injector până la conținut și antetul custom. */
export interface DialogHostConfig<TData = unknown> extends DynamicDialogConfig<TData> {
  readonly dialogRef: DialogRef<unknown>;
  readonly dialogConfig: DialogConfig<TData>;
}

/** Stiva ref-urilor active, în ordinea deschiderii; doar vârful răspunde la tastatură. */
const activeRefs: unknown[] = [];

/** Scoate ref-ul din stiva celor active. */
function detachRef(ref: unknown): void {
  const index: number = activeRefs.indexOf(ref);
  if (index !== -1) {
    activeRefs.splice(index, 1);
  }
}

/** `true` doar pentru cel mai recent dialog activ. */
function isTopmost(ref: unknown): boolean {
  return activeRefs[activeRefs.length - 1] === ref;
}

/** Mâner de închidere pentru un dialog deschis prin `DialogService`. */
export class DialogRef<T> {
  private dynRef: DynamicDialogRef | null = null;
  private source: unknown = null;
  private mounted: unknown = null;
  /** Contor care anunță subsolul când conținutul a fost montat și își poate citi validitatea. */
  private readonly mountedVersion = signal<number>(0);
  private payload: T | null = null;
  private settle: ((value: T | null) => void) | null = null;
  private closed = false;
  private previousFocus: HTMLElement | null = null;

  /** Rezultatul dialogului; se rezolvă la închiderea reală cu payload-ul reținut sau `null`. */
  readonly result: Promise<T | null>;

  constructor(
    private readonly formEnabled: boolean = true,
    private readonly unsaved: UnsavedChangesService | null = null,
    private readonly shortcuts: ShortcutService | null = null,
  ) {
    this.result = new Promise<T | null>((resolve: (value: T | null) => void) => {
      this.settle = resolve;
    });
  }

  /** Atașează referința PrimeNG și sursa conținutului (instanță sau getter); înregistrează tastatura. */
  bind(dynRef: DynamicDialogRef, content: unknown): void {
    this.dynRef = dynRef;
    this.source = content;
    if (document.activeElement instanceof HTMLElement) {
      this.previousFocus = document.activeElement;
    }
    // Subject-ul PrimeNG nu reia emisia, deci conținutul se poate citi și lazy.
    dynRef.onChildComponentLoaded.pipe(take(1)).subscribe((instance: unknown) => {
      this.mounted = instance;
      this.mountedVersion.update((version: number) => version + 1);
    });
    document.addEventListener('keydown', this.onKeydown);
    activeRefs.push(this);
    dynRef.onClose.pipe(take(1)).subscribe(() => this.finish());
    // Instanța poate fi distrusă fără `onClose`; și atunci ref-ul iese din stivă.
    dynRef.onDestroy.pipe(take(1)).subscribe(() => this.finish());
  }

  /** Reține rezultatul și închide real (prin garda la `form: true`); refuzul păstrează dialogul deschis. */
  async close(result: T): Promise<boolean> {
    this.payload = result;
    return this.hide();
  }

  /** Închide fără rezultat; gardă doar la `form: true`. */
  async cancel(): Promise<boolean> {
    this.payload = null;
    return this.hide();
  }

  /** `true` când conținutul permite salvarea; formele fără `valid` rămân salvabile. */
  canSave(): boolean {
    // Citim contorul ca subsolul să se reevalueze după montarea conținutului.
    this.mountedVersion();
    const content: unknown = this.content();
    if (content === null || typeof content !== 'object') {
      return true;
    }
    const valid = (content as FormDialog).valid;
    return valid === undefined ? true : valid();
  }

  /** Cere conținutului `FormDialog` să salveze; fără efect la `form: false`. */
  requestSave(): void {
    if (!this.formEnabled) {
      return;
    }
    const content: unknown = this.content();
    if (content === null || typeof content !== 'object') {
      return;
    }
    if (typeof (content as FormDialog).submit !== 'function') {
      return;
    }
    void (content as FormDialog).submit();
  }

  /** Instanța montată a conținutului, citită din getter dacă evenimentul de montare a fost ratat. */
  private content(): unknown {
    if (this.mounted !== null) {
      return this.mounted;
    }
    if (typeof this.source === 'function') {
      this.mounted = (this.source as () => unknown)();
    } else {
      this.mounted = this.source;
    }
    return this.mounted;
  }

  /** Rezolvă promisiunea la închiderea reală, cu payload-ul reținut. */
  private finish(): void {
    document.removeEventListener('keydown', this.onKeydown);
    detachRef(this);
    const settle = this.settle;
    this.settle = null;
    this.previousFocus?.focus();
    settle?.(this.payload);
  }

  /** Tratează Esc și cererea de salvare cât confirmul de renunțare e închis. */
  private readonly onKeydown = (event: KeyboardEvent): void => {
    if (event.defaultPrevented || this.closed) {
      return;
    }
    // Un ref vechi sau orfan nu are voie să înghită tastatura unei foi mai noi.
    if (!isTopmost(this)) {
      return;
    }
    // Cât confirmul de renunțare e deschis, tastatura aparține lui.
    if (this.unsaved?.confirmationVisible() === true) {
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      void this.cancel();
      return;
    }
    if (this.isSaveRequest(event)) {
      event.preventDefault();
      this.requestSave();
    }
  };

  /** Verifică mod+S sau Enter într-un câmp de formular. */
  private isSaveRequest(event: KeyboardEvent): boolean {
    if (!this.formEnabled) {
      return false;
    }
    if (this.shortcuts?.matches(event, { key: 's', mod: true }) === true) {
      return true;
    }
    const target: EventTarget | null = event.target;
    const tag: string = target instanceof HTMLElement ? target.tagName : '';
    return event.key === 'Enter' && (tag === 'INPUT' || tag === 'SELECT');
  }

  /** Închide dialogul PrimeNG după gardă; `false` dacă garda a refuzat sau dialogul e deja închis. */
  private async hide(): Promise<boolean> {
    const dynRef: DynamicDialogRef | null = this.dynRef;
    if (!dynRef || this.closed) {
      return false;
    }
    if (this.formEnabled && this.unsaved !== null) {
      const confirmed: boolean = await this.unsaved.confirmDiscard();
      if (!confirmed || this.closed) {
        return false;
      }
    }
    this.closed = true;
    dynRef.close();
    return true;
  }
}

/** Injectează `DialogRef`-ul dialogului curent (conținut și antet custom). */
export function injectDialogRef<T>(): DialogRef<T> {
  const host = inject(DynamicDialogConfig) as DialogHostConfig;
  return host.dialogRef as unknown as DialogRef<T>;
}

/** Injectează configurația dialogului curent (folosită de antetul custom pentru titlu/descriere). */
export function injectDialogConfig<TData = unknown>(): DialogConfig<TData> {
  const host = inject(DynamicDialogConfig) as DialogHostConfig<TData>;
  return host.dialogConfig;
}

/** Injectează datele din configul dialogului curent. */
export function injectDialogData<TData>(): TData | undefined {
  return injectDialogConfig<TData>().data;
}
