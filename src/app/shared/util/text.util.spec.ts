import { trimOrNull } from './text.util';

describe('trimOrNull', () => {
  it('elimină spațiile din jur', () => {
    expect(trimOrNull('  Ana  ')).toBe('Ana');
  });

  it('întoarce null pentru text gol sau doar spații', () => {
    expect(trimOrNull('')).toBeNull();
    expect(trimOrNull('   ')).toBeNull();
  });

  it('păstrează textul interior neschimbat', () => {
    expect(trimOrNull('Ana Maria')).toBe('Ana Maria');
  });
});
