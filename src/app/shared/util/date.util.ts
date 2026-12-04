const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;

/** Textul afișat când data lipsește sau este invalidă. */
export const DATE_EMPTY = '—';

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

/** Parsează strict o dată ISO `YYYY-MM-DD` în componente locale. */
export function parseIsoDate(value: string | null | undefined): Date | null {
  if (typeof value !== 'string' || !ISO_DATE.test(value)) {
    return null;
  }
  const year: number = Number(value.slice(0, 4));
  const month: number = Number(value.slice(5, 7));
  const day: number = Number(value.slice(8, 10));
  const date: Date = new Date(year, month - 1, day);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return null;
  }
  return date;
}

/** Serializează o dată ca ISO `YYYY-MM-DD` din componente locale. */
export function toIsoDate(date: Date | null): string {
  if (!date || Number.isNaN(date.getTime())) {
    return '';
  }
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Formatează o dată ISO ca `dd.MM.yyyy`; valorile invalide devin `—`. */
export function formatDate(value: string | null | undefined): string {
  const date: Date | null = parseIsoDate(value);
  if (!date) {
    return DATE_EMPTY;
  }
  return `${pad(date.getDate())}.${pad(date.getMonth() + 1)}.${date.getFullYear()}`;
}

/** Formatează o dată ISO lungă, în locale-ul dat (ex. „12 iunie 2026”); invalid → „—”. */
export function formatDateLong(value: string | null | undefined, locale: string): string {
  const date: Date | null = parseIsoDate(value);
  if (!date) {
    return DATE_EMPTY;
  }
  return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', year: 'numeric' }).format(
    date,
  );
}

/** Zilele dintre azi și dată, calculate pe miezurile locale de zi. */
export function daysUntil(value: string, today: Date = new Date()): number | null {
  const target: Date | null = parseIsoDate(value);
  if (!target) {
    return null;
  }
  const start: Date = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.round((target.getTime() - start.getTime()) / 86_400_000);
}

/** Construiește o dată locală din ora „HH:mm”; dată invalidă pentru format greșit. */
export function hhmmToDate(value: string | null | undefined): Date {
  const match: RegExpMatchArray | null = typeof value === 'string' ? value.match(HHMM) : null;
  if (!match) {
    return new Date(NaN);
  }
  // Data de bază este fixă; contează doar ora locală.
  return new Date(1970, 0, 1, Number(match[1]), Number(match[2]), 0, 0);
}

/** Formatează ora locală a unei date ca „HH:mm”; text gol pentru dată invalidă. */
export function dateToHhmm(date: Date | null): string {
  if (!date || Number.isNaN(date.getTime())) {
    return '';
  }
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** Data unui eveniment, cu prefixul `~` când data este doar estimată. */
export function formatEventDate(
  date: string | null | undefined,
  isEstimated: boolean,
): string {
  const formatted: string = formatDate(date);
  if (formatted === DATE_EMPTY) {
    return formatted;
  }
  return `${isEstimated ? '~' : ''}${formatted}`;
}
