import { inject } from '@angular/core';
import { CanDeactivateFn } from '@angular/router';

import { ThemeService } from '../services/theme.service';

/** Interfața pe care o expune o pagină cu modificări nesalvate. */
interface DeactivatableWithTheme {
  /** Confirmă părăsirea; `true` dacă utilizatorul acceptă să renunțe. */
  canDeactivate?(): boolean | Promise<boolean>;
}

/**
 * Blochează părăsirea rutei cât timp există modificări de temă nesalvate,
 * cerând confirmarea utilizatorului înainte de a le pierde.
 */
export const unsavedChangesGuard: CanDeactivateFn<DeactivatableWithTheme> = () => {
  const theme: ThemeService = inject(ThemeService);
  if (!theme.isDirty()) {
    return true;
  }
  return theme.confirmDiscard();
};