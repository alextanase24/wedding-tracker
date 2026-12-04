import {
  formatQuantity,
  parseQuantity,
  roundHalfUp,
} from './quantity.util';

describe('quantity.util', () => {
  it('citește cantități cu cel mult două zecimale', () => {
    expect(parseQuantity('2')).toEqual({ ok: true, x100: 200 });
    expect(parseQuantity('1,25')).toEqual({ ok: true, x100: 125 });
    expect(parseQuantity('0.5')).toEqual({ ok: true, x100: 50 });
    expect(parseQuantity(' 3,00 ')).toEqual({ ok: true, x100: 300 });
  });

  it('respinge textul gol, valorile negative și zecimalele prea multe', () => {
    expect(parseQuantity('')).toEqual({ ok: false, reason: 'empty' });
    expect(parseQuantity('   ')).toEqual({ ok: false, reason: 'empty' });
    expect(parseQuantity('-1')).toEqual({ ok: false, reason: 'negative' });
    expect(parseQuantity('1,234')).toEqual({ ok: false, reason: 'precision' });
    expect(parseQuantity('abc')).toEqual({ ok: false, reason: 'invalid' });
  });

  it('formatează sutimile fără zecimale inutile', () => {
    expect(formatQuantity(200)).toBe('2');
    expect(formatQuantity(125)).toBe('1,25');
    expect(formatQuantity(50)).toBe('0,5');
    expect(formatQuantity(null)).toBe('');
    expect(formatQuantity(undefined)).toBe('');
  });

  it('rotunjește half-up la întreg', () => {
    expect(roundHalfUp(5, 2)).toBe(3);
    expect(roundHalfUp(4, 2)).toBe(2);
    expect(roundHalfUp(1, 3)).toBe(0);
    expect(roundHalfUp(7, 0)).toBe(0);
  });
});