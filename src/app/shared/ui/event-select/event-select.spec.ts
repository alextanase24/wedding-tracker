import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { providePrimeNG } from 'primeng/config';

import { EventSelect, formatEventDate } from './event-select';
import { Event } from '../../../core/models';
import { WEDDING_PRESET, THEME_OPTIONS } from '../../../core/theme/theme.config';

/** Construiește un eveniment de test. */
function event(id: number, name: string, date: string | null = null, isEstimated = false): Event {
  return { id, name, date, location: null, isEstimated };
}

/** Vederea de test a membrilor protejați folosiți în aserțiuni. */
interface SelectView {
  readonly options: () => readonly { value: number | null; label: string }[];
  readonly onSelect: (value: number | null) => void;
}

/** Gazda de test pentru legarea bidirecțională a selecției. */
@Component({
  imports: [EventSelect],
  template: `<wt-event-select [events]="events" [(selectedId)]="value" />`,
})
class TestHost {
  readonly events: readonly Event[] = [
    event(1, 'Cununie', '2026-07-12', true),
    event(2, 'Nuntă'),
  ];
  value: number | null = null;
}

describe('EventSelect', () => {
  /** Instanța comutatorului, văzută ca membri de test. */
  function selectView(fixture: ComponentFixture<unknown>): SelectView {
    const instance = fixture.debugElement
      .query(By.directive(EventSelect))
      .injector.get(EventSelect) as EventSelect;
    return instance as unknown as SelectView;
  }

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        providePrimeNG({ theme: { preset: WEDDING_PRESET, options: THEME_OPTIONS } }),
      ],
    });
  });

  it('afișează opțiunile din lista de evenimente, cu „~” la data estimată', () => {
    const fixture: ComponentFixture<TestHost> = TestBed.createComponent(TestHost);
    fixture.detectChanges();
    const view = selectView(fixture);

    expect(view.options().map((option) => option.value)).toEqual([1, 2]);
    const labels: readonly string[] = view.options().map((option) => option.label);
    expect(labels[0]).toMatch(/^Cununie · ~.*2026$/);
    expect(labels[1]).toBe('Nuntă');
  });

  it('emite selecția prin legarea bidirecțională', () => {
    const fixture: ComponentFixture<TestHost> = TestBed.createComponent(TestHost);
    fixture.detectChanges();
    const view = selectView(fixture);
    const host: TestHost = fixture.componentInstance;

    view.onSelect(2);
    expect(host.value).toBe(2);
  });

  it('afișează starea goală cu text și legătură spre Evenimente, fără dropdown', () => {
    const fixture: ComponentFixture<EventSelect> = TestBed.createComponent(EventSelect);
    fixture.componentRef.setInput('events', []);
    fixture.detectChanges();

    const element: HTMLElement = fixture.nativeElement;
    expect(element.querySelector('p-select')).toBeNull();
    expect(element.textContent).toContain('Niciun eveniment. Adaugă unul în Evenimente.');
    const link: HTMLAnchorElement | null = element.querySelector('a');
    expect(link?.getAttribute('href')).toBe('/events');
  });

  it('modul implicit este eveniment unic: fără opțiunea „Toate evenimentele”', () => {
    const fixture: ComponentFixture<EventSelect> = TestBed.createComponent(EventSelect);
    fixture.componentRef.setInput('events', [event(1, 'Cununie')]);
    fixture.detectChanges();

    const view = fixture.componentInstance as unknown as SelectView;
    expect(view.options().map((option) => option.value)).toEqual([1]);
    expect(view.options().some((option) => option.label === 'Toate evenimentele')).toBe(false);
  });

  it('allowAll adaugă opțiunea „Toate evenimentele” cu valoarea null, în față', () => {
    const fixture: ComponentFixture<EventSelect> = TestBed.createComponent(EventSelect);
    fixture.componentRef.setInput('events', [event(1, 'Cununie'), event(2, 'Nuntă')]);
    fixture.componentRef.setInput('allowAll', true);
    fixture.detectChanges();

    const view = fixture.componentInstance as unknown as SelectView;
    expect(view.options().map((option) => option.value)).toEqual([null, 1, 2]);
    expect(view.options()[0].label).toBe('Toate evenimentele');
  });

  it('păstrează numele lungi întregi în eticheta opțiunii, cu „~” la data estimată', () => {
    const fixture: ComponentFixture<EventSelect> = TestBed.createComponent(EventSelect);
    const longName = 'Cununia familiei Popescu-Ionescu de la Conacul Boșotenu, jud. Argeș';
    fixture.componentRef.setInput('events', [event(1, longName, '2026-08-01', true)]);
    fixture.detectChanges();

    const view = fixture.componentInstance as unknown as SelectView;
    const label: string = view.options()[0].label;
    expect(label).toContain(longName);
    expect(label).toContain('~');
  });
});

describe('formatEventDate', () => {
  it('formatează numeric și pune prefixul ~ pentru date estimate', () => {
    expect(formatEventDate('2026-05-02', false)).toBe('02.05.2026');
    expect(formatEventDate('2026-05-02', true)).toBe('~02.05.2026');
  });
});
