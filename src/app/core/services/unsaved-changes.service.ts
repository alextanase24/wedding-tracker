import { Injectable, Signal, signal } from '@angular/core';

/**
 * Urmărește dacă există modificări nesalvate și cere confirmarea utilizatorului
 * înainte de a le pierde. Confirmarea este afișată de `UnsavedChangesDialog`.
 */
@Injectable({ providedIn: 'root' })
export class UnsavedChangesService {
  private readonly dirtyState = signal<boolean>(false);
  private readonly confirmationState = signal<boolean>(false);
  private pendingResolver: ((value: boolean) => void) | null = null;
  private pendingPromise: Promise<boolean> | null = null;

  /** `true` când formularul activ are modificări nesalvate. */
  readonly isDirty: Signal<boolean> = this.dirtyState.asReadonly();

  /** `true` când dialogul de confirmare trebuie afișat. */
  readonly confirmationVisible: Signal<boolean> =
    this.confirmationState.asReadonly();

  /** Marchează formularul activ ca având modificări nesalvate. */
  markDirty(): void {
    this.dirtyState.set(true);
  }

  /** Marchează formularul activ ca salvat. */
  markClean(): void {
    this.dirtyState.set(false);
  }

  /**
   * Cere confirmarea pierderii modificărilor.
   * Întoarce `true` dacă utilizatorul acceptă să renunțe la ele.
   */
  confirmDiscard(): Promise<boolean> {
    if (this.pendingPromise) {
      return this.pendingPromise;
    }

    if (!this.dirtyState()) {
      return Promise.resolve(true);
    }

    this.confirmationState.set(true);
    const promise: Promise<boolean> = new Promise<boolean>(
      (resolve: (value: boolean) => void) => {
        this.pendingResolver = resolve;
      },
    );
    this.pendingPromise = promise;
    return promise;
  }

  /** Închide dialogul de confirmare cu alegerea utilizatorului. */
  resolveDiscard(discard: boolean): void {
    this.confirmationState.set(false);
    const resolver: ((value: boolean) => void) | null = this.pendingResolver;
    this.pendingResolver = null;
    this.pendingPromise = null;

    if (discard) {
      this.dirtyState.set(false);
    }
    resolver?.(discard);
  }
}
