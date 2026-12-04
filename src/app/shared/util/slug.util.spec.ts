import { slugify, uniqueCode } from './slug.util';

describe('slugify', () => {
  it('elimină diacriticele românești', () => {
    expect(slugify('Țuț')).toBe('tut');
    expect(slugify('Șosea')).toBe('sosea');
    expect(slugify('Căsătorie și botez')).toBe('casatorie_si_botez');
    expect(slugify('Müzică')).toBe('muzica');
  });

  it('înlocuiește spațiile și punctuația cu underscore', () => {
    expect(slugify('Tip de invitat')).toBe('tip_de_invitat');
    expect(slugify('Casă & familie!')).toBe('casa_familie');
    expect(slugify('  --Status: trimis--  ')).toBe('status_trimis');
  });

  it('păstrează cifrele și întoarce șir vid fără caractere utile', () => {
    expect(slugify('Etapa 2')).toBe('etapa_2');
    expect(slugify('🎉🎉')).toBe('');
    expect(slugify('')).toBe('');
  });
});

describe('uniqueCode', () => {
  it('întoarce codul de bază când nu există coliziune', () => {
    expect(uniqueCode('Familie', [])).toBe('familie');
    expect(uniqueCode('Familie', ['prieteni'])).toBe('familie');
  });

  it('adaugă sufix numeric la coliziune, ignorând majusculele', () => {
    expect(uniqueCode('Familie', ['Familie'])).toBe('familie_2');
    expect(uniqueCode('Familie', ['familie', 'familie_2'])).toBe('familie_3');
    expect(uniqueCode('Familie', ['familie', 'familie_2', 'familie_3'])).toBe('familie_4');
  });

  it('folosește rezerva `valoare` pentru etichete fără caractere utile', () => {
    expect(uniqueCode('🎉', [])).toBe('valoare');
    expect(uniqueCode('', ['valoare'])).toBe('valoare_2');
  });
});
