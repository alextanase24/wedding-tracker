import {
  dateToHhmm,
  daysUntil,
  formatDate,
  formatEventDate,
  hhmmToDate,
  parseIsoDate,
  toIsoDate,
} from './date.util';

describe('date.util', () => {
  describe('formatDate', () => {
    it('formatează o dată ISO validă ca dd.MM.yyyy', () => {
      expect(formatDate('2027-09-24')).toBe('24.09.2027');
    });

    it('completează cu zerouri ziua și luna', () => {
      expect(formatDate('2028-01-05')).toBe('05.01.2028');
    });

    it('formatează ziua bisectă 29 februarie', () => {
      expect(formatDate('2028-02-29')).toBe('29.02.2028');
    });

    it('returnează liniuța pentru null, undefined și valori invalide', () => {
      expect(formatDate(null)).toBe('—');
      expect(formatDate(undefined)).toBe('—');
      expect(formatDate('')).toBe('—');
      expect(formatDate('2027-13-01')).toBe('—');
      expect(formatDate('2027-02-30')).toBe('—');
      expect(formatDate('2027-9-24')).toBe('—');
      expect(formatDate('24.09.2027')).toBe('—');
    });
  });

  describe('parseIsoDate / toIsoDate', () => {
    it('face round trip pentru date reprezentative', () => {
      for (const iso of ['2027-09-24', '2028-02-29', '2027-12-31', '2028-01-01']) {
        const parsed: Date | null = parseIsoDate(iso);
        expect(parsed).not.toBeNull();
        expect(toIsoDate(parsed)).toBe(iso);
      }
    });

    it('refuză datele inexistente și formatele libere', () => {
      expect(parseIsoDate('2027-02-29')).toBeNull();
      expect(parseIsoDate('2027-04-31')).toBeNull();
      expect(parseIsoDate('2027-1-1')).toBeNull();
      expect(parseIsoDate(null)).toBeNull();
      expect(parseIsoDate(undefined)).toBeNull();
    });

    it('folosește componente locale, fără conversie UTC', () => {
      const parsed: Date | null = parseIsoDate('2027-09-24');
      expect(parsed?.getHours()).toBe(0);
      expect(parsed?.getFullYear()).toBe(2027);
      expect(parsed?.getMonth()).toBe(8);
      expect(parsed?.getDate()).toBe(24);
    });

    it('returnează text gol pentru o dată invalidă', () => {
      expect(toIsoDate(null)).toBe('');
      expect(toIsoDate(new Date('invalid'))).toBe('');
    });
  });

  describe('daysUntil', () => {
    it('calculează zile pozitive, zero și negative', () => {
      const today: Date = new Date(2027, 8, 24, 15, 30);
      expect(daysUntil('2027-09-30', today)).toBe(6);
      expect(daysUntil('2027-09-24', today)).toBe(0);
      expect(daysUntil('2027-09-20', today)).toBe(-4);
    });

    it('trece corect peste granița de an', () => {
      expect(daysUntil('2028-01-01', new Date(2027, 11, 31, 23, 0))).toBe(1);
    });

    it('returnează null pentru o dată invalidă', () => {
      expect(daysUntil('', new Date(2027, 8, 24))).toBeNull();
      expect(daysUntil('2027-02-30', new Date(2027, 8, 24))).toBeNull();
    });
  });

  describe('formatEventDate', () => {
    it('pune prefixul ~ doar când data este estimată', () => {
      expect(formatEventDate('2027-09-24', true)).toBe('~24.09.2027');
      expect(formatEventDate('2027-09-24', false)).toBe('24.09.2027');
    });

    it('returnează liniuța pentru date lipsă', () => {
      expect(formatEventDate(null, true)).toBe('—');
      expect(formatEventDate(undefined, false)).toBe('—');
      expect(formatEventDate('2027-13-01', true)).toBe('—');
    });
  });

  describe('hhmmToDate / dateToHhmm', () => {
    it('face round trip pentru 00:00, 12:34 și 23:59', () => {
      for (const value of ['00:00', '12:34', '23:59']) {
        expect(dateToHhmm(hhmmToDate(value))).toBe(value);
      }
    });

    it('folosește componente locale, fără conversie UTC', () => {
      const date: Date = hhmmToDate('23:59');
      expect(date.getHours()).toBe(23);
      expect(date.getMinutes()).toBe(59);
      expect(dateToHhmm(new Date(2027, 8, 24, 0, 0))).toBe('00:00');
    });

    it('refuză orele și datele invalide', () => {
      expect(Number.isNaN(hhmmToDate('24:00').getTime())).toBe(true);
      expect(Number.isNaN(hhmmToDate('12:60').getTime())).toBe(true);
      expect(Number.isNaN(hhmmToDate(null).getTime())).toBe(true);
      expect(dateToHhmm(new Date(NaN))).toBe('');
      expect(dateToHhmm(null)).toBe('');
    });
  });
});
