const MAX_SUBUNITS = Number.MAX_SAFE_INTEGER;

const GROUPED_COMMA = /^[+-]?\d{1,3}(\.\d{3})+,\d{1,2}$/;
const PLAIN_COMMA = /^[+-]?\d+,\d{1,2}$/;
const PLAIN_DOT = /^[+-]?\d+\.\d{1,2}$/;
const GROUPED_DOT = /^[+-]?\d{1,3}(,\d{3})+\.\d{1,2}$/;
const PLAIN_INTEGER = /^\+?\d+$/;
const GROUPED_INTEGER = /^\+?\d{1,3}(\.\d{3})+$/;
const SINGLE_SEPARATOR = /^\+?\d+[.,]\d+$/;
const NUMERIC = /^\+?[\d.,]+$/;

/** Suma în subunități care nu mai poate fi reprezentată exact. */
export class MoneyOverflowError extends Error {
  constructor() {
    super('Suma depășește limita de precizie.');
    this.name = 'MoneyOverflowError';
  }
}

/** Rezultatul respingerii unui text care nu este o sumă validă. */
export interface MoneyParseFailure {
  readonly ok: false;
  readonly reason: 'empty' | 'invalid' | 'precision' | 'negative' | 'overflow';
}

/** Rezultatul citirii unui text ca sumă în subunități. */
export type MoneyParseResult =
  | { readonly ok: true; readonly subunits: number }
  | MoneyParseFailure;

/** Numărul de zecimale scrise după separatorul dat. */
function decimalsAfter(text: string, separator: string): number {
  const position: number = text.lastIndexOf(separator);
  return position < 0 ? 0 : text.length - position - 1;
}

/** Cifrele rămase după îndepărtarea separatoarelor, sau `null` la depășire. */
function digitsOf(text: string): number | null {
  const digits: string = text.replace(/[.,]/g, '');
  return digits.length > 15 ? null : Number(digits);
}

/** Scalează cifrele la subunități, cu virgulă flotantă doar pentru puteri de zece. */
function toSubunits(digits: number, scale: number): number {
  return scale === 0 ? digits * 100 : scale === 1 ? digits * 10 : digits;
}

/**
 * Citește un text introdus de utilizator ca sumă în subunități (zecimi de leu).
 * Acceptă „12.500,50” și „12500.5”; respinge textul, zecimalele peste două
 * cifre, valorile negative și depășirea preciziei întregului.
 */
export function parseMoney(text: string): MoneyParseResult {
  const trimmed: string = text.trim();
  if (trimmed === '') {
    return { ok: false, reason: 'empty' };
  }
  if (trimmed.startsWith('-')) {
    return { ok: false, reason: 'negative' };
  }
  if (!NUMERIC.test(trimmed)) {
    return { ok: false, reason: 'invalid' };
  }

  if (PLAIN_INTEGER.test(trimmed) || GROUPED_INTEGER.test(trimmed)) {
    const digits: number | null = digitsOf(trimmed);
    return digits === null ? { ok: false, reason: 'overflow' } : { ok: true, subunits: digits * 100 };
  }
  const comma: boolean = trimmed.includes(',');
  const separator: string = comma ? ',' : '.';
  if (SINGLE_SEPARATOR.test(trimmed) && decimalsAfter(trimmed, separator) > 2) {
    return { ok: false, reason: 'precision' };
  }
  if (!(comma ? PLAIN_COMMA.test(trimmed) || GROUPED_COMMA.test(trimmed) : PLAIN_DOT.test(trimmed) || GROUPED_DOT.test(trimmed))) {
    return { ok: false, reason: 'invalid' };
  }
  const scale: number = decimalsAfter(trimmed, separator);
  const digits: number | null = digitsOf(trimmed);
  if (digits === null) {
    return { ok: false, reason: 'overflow' };
  }
  const subunits: number = toSubunits(digits, scale);
  return subunits > MAX_SUBUNITS
    ? { ok: false, reason: 'overflow' }
    : { ok: true, subunits };
}

/** Codul implicit al monedei afișate. */
export const DEFAULT_CURRENCY = 'RON';

/** Validează codul monedei; orice altă valoare revine la `RON`. */
export function normalizeCurrency(currency: string | null | undefined): string {
  const code: string = (currency ?? '').trim().toUpperCase();
  return /^[A-Z]{3}$/.test(code) ? code : DEFAULT_CURRENCY;
}

function groupThousands(digits: string): string {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

/** Subunitățile fără monedă, grupate pe mii și cu virgulă zecimală. */
function groupedAmount(absolute: number): string {
  const whole: string = groupThousands(String(Math.trunc(absolute / 100)));
  const fraction: string = String(absolute % 100).padStart(2, '0');
  return `${whole},${fraction}`;
}

/**
 * Formatează o sumă din subunități cu gruparea `ro-RO` și moneda dată.
 * Valoarea stocată nu trece prin operații cu virgulă.
 */
export function formatMoney(
  subunits: number,
  currency: string | null | undefined = DEFAULT_CURRENCY,
): string {
  const safe: number = Number.isFinite(subunits) ? Math.trunc(subunits) : 0;
  const sign: string = safe < 0 ? '-' : '';
  return `${sign}${groupedAmount(Math.abs(safe))} ${normalizeCurrency(currency)}`;
}

/** Valoarea afișată într-un câmp de sumă: textul tastat sau suma stocată. */
export function formatMoneyInput(subunits: number, draft: string | null): string {
  const safe: number = Number.isFinite(subunits) ? Math.trunc(subunits) : 0;
  return draft === null ? groupedAmount(Math.abs(safe)) : draft;
}

/** Ridică o excepție de precizie pentru sumele prea mari. */
export function assertMoneyRange(subunits: number): number {
  if (!Number.isSafeInteger(subunits) || subunits > MAX_SUBUNITS) {
    throw new MoneyOverflowError();
  }
  return subunits;
}