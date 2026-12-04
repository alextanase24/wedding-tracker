import { Dict } from './i18n/dict';
import { AppError } from './models';

/** Tipurile de eroare cunoscute, întoarse de comenzile Tauri. */
const APP_ERROR_KINDS: readonly string[] = [
  'validation',
  'not_found',
  'in_use',
  'system_row',
  'database',
];

/**
 * Verifică dacă o valoare respinsă are forma unei erori `AppError` de backend.
 * Erorile de rețea sau alte valori aruncate nu trec de această verificare.
 */
export function isAppError(cause: unknown): cause is AppError {
  if (typeof cause !== 'object' || cause === null) {
    return false;
  }
  const candidate: { kind?: unknown; count?: unknown } = cause as {
    kind?: unknown;
    count?: unknown;
  };
  if (typeof candidate.kind !== 'string' || !APP_ERROR_KINDS.includes(candidate.kind)) {
    return false;
  }
  // `in_use` are obligatoriu numărul de înregistrări care blochează ștergerea.
  return candidate.kind !== 'in_use' || typeof candidate.count === 'number';
}

/**
 * Mesajul în limba activă pentru orice respingere: un `AppError` de backend sau
 * o eroare necunoscută (rețea, comandă Tauri indisponibilă).
 */
export function appErrorMessage(cause: unknown, dict: Dict): string {
  if (!isAppError(cause)) {
    return dict.errors.fallback;
  }
  switch (cause.kind) {
    case 'validation':
      return dict.errors.validation;
    case 'not_found':
      return dict.errors.notFound;
    case 'in_use':
      return dict.errors.inUse.replace('{N}', String(cause.count));
    case 'system_row':
      return dict.errors.systemRow;
    case 'database':
      return dict.errors.database;
  }
}
