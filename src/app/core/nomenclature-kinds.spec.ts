import { EN } from './i18n/en';
import { RO } from './i18n/ro';
import { NOMENCLATURE_KINDS } from './nomenclature-kinds';

describe('NOMENCLATURE_KINDS', () => {
  it('are 14 tipuri, cu group la final', () => {
    expect(NOMENCLATURE_KINDS).toHaveLength(14);
    expect(NOMENCLATURE_KINDS[13].kind).toBe('group');
  });

  it('cheile de etichetă RO/EN sunt la paritate', () => {
    const ro = RO.settings.nomenclature.kinds;
    const en = EN.settings.nomenclature.kinds;
    for (const entry of NOMENCLATURE_KINDS) {
      const key = entry.labelKey.split('.').pop() as keyof typeof ro;
      expect(ro[key]).toBeTruthy();
      expect(en[key]).toBeTruthy();
    }
  });
});