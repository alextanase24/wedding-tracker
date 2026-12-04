import { TestBed } from '@angular/core/testing';

import { UnsavedChangesService } from '../../../core/services/unsaved-changes.service';

/** Durata maximă de așteptare pentru demontarea foilor, în milisecunde. */
const MAX_WAIT_MS = 500;

/** Pasul de așteptare pentru demontarea foilor, în milisecunde. */
const STEP_MS = 25;

/** Așteaptă un tick de timer ca microtask-urile și animația de ieșire să avanseze. */
function pause(): Promise<void> {
  return new Promise<void>((resolve: () => void) => setTimeout(resolve, STEP_MS));
}

/** Serviciul de modificări nesalvate din TestBed, dacă testul l-a configurat. */
function resolveUnsaved(): UnsavedChangesService | null {
  try {
    return TestBed.inject(UnsavedChangesService, null);
  } catch {
    return null;
  }
}

/**
 * Închide toate foile rămase deschise și curăță DOM-ul, ca ref-urile orfane
 * să nu mai fure tastatura testelor următoare.
 */
export async function cleanupDialogs(): Promise<void> {
  const unsaved: UnsavedChangesService | null = resolveUnsaved();
  unsaved?.markClean();
  if (unsaved?.confirmationVisible() === true) {
    unsaved.resolveDiscard(true);
  }
  for (const close of [...document.querySelectorAll<HTMLButtonElement>('.p-dialog .wt-sheet__close')]) {
    close.click();
  }
  await Promise.resolve();
  await Promise.resolve();
  unsaved?.resolveDiscard(true);

  const startedAt: number = Date.now();
  while (document.querySelector('.p-dialog-mask') !== null && Date.now() - startedAt < MAX_WAIT_MS) {
    await pause();
  }
  for (const mask of [...document.querySelectorAll('.p-dialog-mask')]) {
    mask.remove();
  }
  document.body.classList.remove('p-overflow-hidden');
  document.body.style.overflow = '';
}
