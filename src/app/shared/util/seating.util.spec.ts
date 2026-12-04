import {
  DEFAULT_TABLE_SEATS,
  DEFAULT_TABLE_SHAPE,
  nextTableName,
  seatInitials,
} from './seating.util';

describe('seatInitials', () => {
  it('ia primele două inițiale, cu diacritice păstrate', () => {
    expect(seatInitials('Ana Popescu', false)).toBe('AP');
    expect(seatInitials('Ștefan Iordache', false)).toBe('ȘI');
    expect(seatInitials('Măriuca Șerban', false)).toBe('MȘ');
  });

  it('un singur cuvânt dă o singură literă', () => {
    expect(seatInitials('Radical', false)).toBe('R');
  });

  it('însoțitor fără nume dă `+1`, iar gol fără însoțitor dă șir vid', () => {
    expect(seatInitials('', true)).toBe('+1');
    expect(seatInitials('   ', true)).toBe('+1');
    expect(seatInitials('', false)).toBe('');
  });

  it('însoțitor cu nume folosește inițialele numelui', () => {
    expect(seatInitials('Ana', true)).toBe('A');
  });
});

describe('nextTableName', () => {
  it('începe de la „Masa 1” fără mese', () => {
    expect(nextTableName([])).toBe('Masa 1');
  });

  it('sare peste numerele ocupate și umple golurile', () => {
    expect(nextTableName([{ name: 'Masa 1' }, { name: 'Masa 3' }])).toBe('Masa 2');
    expect(nextTableName([{ name: 'Masa 1' }, { name: 'Masa 2' }])).toBe('Masa 3');
  });

  it('reia cel mai mic număr liber după ștergeri', () => {
    expect(nextTableName([{ name: 'Masa 2' }, { name: 'Masa 3' }])).toBe('Masa 1');
  });
});

describe('default table', () => {
  it('forma implicită este ROUND, iar locurile 10', () => {
    expect(DEFAULT_TABLE_SHAPE).toBe('round');
    expect(DEFAULT_TABLE_SEATS).toBe(10);
  });
});