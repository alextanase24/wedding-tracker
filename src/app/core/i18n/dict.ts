import { RO } from './ro';

/** Lărgește un tip `as const` la șiruri generice, pentru forma publică a dicționarului. */
type Widen<T> = { [K in keyof T]: T[K] extends string ? string : Widen<T[K]> };

/** Dicționarul de traduceri, cu aceeași structură de chei ca `RO`. */
export type Dict = Widen<typeof RO>;

/** Rezolvă o cheie punctată (ex. `nav.dashboard`) în dicționar; `''` dacă lipsește. */
export function resolveDictKey(dict: Dict, path: string): string {
  let current: unknown = dict;
  for (const part of path.split('.')) {
    if (typeof current !== 'object' || current === null || !(part in current)) {
      return '';
    }
    current = (current as Record<string, unknown>)[part];
  }
  return typeof current === 'string' ? current : '';
}
