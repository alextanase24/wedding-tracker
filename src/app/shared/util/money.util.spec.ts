import {
  DEFAULT_CURRENCY,
  formatMoney,
  MoneyParseResult,
  normalizeCurrency,
  parseMoney,
} from './money.util';

describe('parseMoney', () => {
  it('citește „12.500,50” ca 1250050 subunități', () => {
    const result: MoneyParseResult = parseMoney('12.500,50');
    expect(result).toEqual({ ok: true, subunits: 1250050 });
  });

  it('citește „12500.5” ca 1250050 subunități', () => {
    expect(parseMoney('12500.5')).toEqual({ ok: true, subunits: 1250050 });
  });

  it('acceptă o zecimală, fără zecimale și cu spații în capete', () => {
    expect(parseMoney(' 12,5 ')).toEqual({ ok: true, subunits: 1250 });
    expect(parseMoney('12')).toEqual({ ok: true, subunits: 1200 });
    expect(parseMoney('0,07')).toEqual({ ok: true, subunits: 7 });
    expect(parseMoney('1.234.567')).toEqual({ ok: true, subunits: 123456700 });
    expect(parseMoney('12.345')).toEqual({ ok: true, subunits: 1234500 });
  });

  it('respinge textul și zecimalele peste două cifre', () => {
    expect(parseMoney('abc')).toEqual({ ok: false, reason: 'invalid' });
    expect(parseMoney('12,5x')).toEqual({ ok: false, reason: 'invalid' });
    expect(parseMoney('12,345')).toEqual({ ok: false, reason: 'precision' });
    expect(parseMoney('12.345,678')).toEqual({ ok: false, reason: 'invalid' });
  });

  it('respinge valorile negative și textul vid', () => {
    expect(parseMoney('-5')).toEqual({ ok: false, reason: 'negative' });
    expect(parseMoney('')).toEqual({ ok: false, reason: 'empty' });
    expect(parseMoney('   ')).toEqual({ ok: false, reason: 'empty' });
  });

  it('respinge sumele peste precizia întregului sigur', () => {
    expect(parseMoney('90071992547409,99')).toEqual({ ok: false, reason: 'overflow' });
  });
});

describe('formatMoney', () => {
  it('grupează miile cu punct și afișează moneda implicită', () => {
    expect(formatMoney(1250050)).toBe('12.500,50 RON');
    expect(formatMoney(0)).toBe('0,00 RON');
    expect(formatMoney(7)).toBe('0,07 RON');
  });

  it('folosește moneda primită și normalizează valorile lipsă', () => {
    expect(formatMoney(1250050, 'eur')).toBe('12.500,50 EUR');
    expect(formatMoney(1250050, '')).toBe('12.500,50 RON');
    expect(formatMoney(1250050, 'X')).toBe('12.500,50 RON');
  });

  it('nu pierde precizia la sume mari, doar rotunjește subunitățile', () => {
    expect(formatMoney(90071992547409)).toBe('900.719.925.474,09 RON');
    expect(formatMoney(1250050.7)).toBe('12.500,50 RON');
    expect(formatMoney(Number.NaN)).toBe('0,00 RON');
  });
});

describe('normalizeCurrency', () => {
  it('păstrează codurile de trei litere și revine la RON', () => {
    expect(normalizeCurrency('ron')).toBe('RON');
    expect(normalizeCurrency('GBP')).toBe('GBP');
    expect(normalizeCurrency(null)).toBe(DEFAULT_CURRENCY);
    expect(normalizeCurrency(undefined)).toBe(DEFAULT_CURRENCY);
  });
});