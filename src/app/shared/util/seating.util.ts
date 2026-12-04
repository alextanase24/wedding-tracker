import { TableShape } from './seat-layout.util';

/** Forma implicită a unei mese noi; `head` există, dar nu este implicită. */
export const DEFAULT_TABLE_SHAPE: TableShape = 'round';

/** Numărul implicit de locuri al unei mese noi. */
export const DEFAULT_TABLE_SEATS = 10;

/** Spațiul implicit între locuri, în procentele scenei. */
export const DEFAULT_TABLE_SEAT_GAP = 3;

/**
 * Primele două inițiale ale numelui, cu diacritice păstrate; `+1` pentru un
 * însoțitor fără nume.
 */
export function seatInitials(displayName: string, isPlusOne: boolean): string {
  const trimmed: string = displayName.trim();
  if (trimmed.length === 0) {
    return isPlusOne ? '+1' : '';
  }
  const words: string[] = trimmed.split(/\s+/);
  return words
    .slice(0, 2)
    .map((word: string) => word.charAt(0).toUpperCase())
    .join('');
}

/** Cel mai mic `N` liber pentru „Masa N”, printre mesele active. */
export function nextTableName(liveTables: { name: string }[]): string {
  const used = new Set(liveTables.map((table: { name: string }) => table.name));
  let index = 1;
  while (used.has(`Masa ${index}`)) {
    index += 1;
  }
  return `Masa ${index}`;
}