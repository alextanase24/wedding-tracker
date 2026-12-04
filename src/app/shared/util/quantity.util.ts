/** Rezultatul respingerii unui text care nu este o cantitate validă. */
export interface QuantityParseFailure {
  readonly ok: false;
  readonly reason: 'empty' | 'invalid' | 'precision' | 'negative' | 'overflow';
}

/** Rezultatul citirii unui text ca sutimi de unitate. */
export type QuantityParseResult =
  | { readonly ok: true; readonly x100: number }
  | QuantityParseFailure;

const MAX_X100 = 1_000_000_000;
const PLAIN = /^\+?\d+([.,]\d+)?$/;

/** Rotunjește un raport cu half-up la întreg, fără virgulă flotantă. */
export function roundHalfUp(numerator: number, denominator: number): number {
  if (denominator === 0) {
    return 0;
  }
  const sign: number = numerator < 0 ? -1 : 1;
  return sign * Math.floor((Math.abs(numerator) + denominator / 2) / denominator);
}

/**
 * Citește un text introdus de utilizator ca sutimi de unitate (ex. „1,25” → 125).
 * Acceptă cel mult două zecimale; textul gol, valorile negative și zecimalele
 * prea multe sunt respinse.
 */
export function parseQuantity(text: string): QuantityParseResult {
  const trimmed: string = text.trim();
  if (trimmed === '') {
    return { ok: false, reason: 'empty' };
  }
  if (trimmed.startsWith('-')) {
    return { ok: false, reason: 'negative' };
  }
  if (!PLAIN.test(trimmed)) {
    return { ok: false, reason: 'invalid' };
  }
  const separator: string = trimmed.includes(',') ? ',' : '.';
  const fraction: string = trimmed.slice(trimmed.lastIndexOf(separator) + 1);
  if (fraction.length > 2) {
    return { ok: false, reason: 'precision' };
  }
  const digits: number = Number(trimmed.replace(',', '.'));
  const x100: number = Math.round(digits * 100);
  return x100 > MAX_X100 ? { ok: false, reason: 'overflow' } : { ok: true, x100 };
}

/** Formatează o valoare în sutimi ca text cu cel mult două zecimale. */
export function formatQuantity(x100: number | null | undefined): string {
  if (typeof x100 !== 'number' || !Number.isFinite(x100)) {
    return '';
  }
  const safe: number = Math.trunc(x100);
  const whole: string = String(Math.trunc(safe / 100));
  const fraction: number = Math.abs(safe % 100);
  if (fraction === 0) {
    return whole;
  }
  return `${whole},${String(fraction).padStart(2, '0').replace(/0$/, '')}`;
}