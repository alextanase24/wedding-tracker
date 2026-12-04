import { TestBed } from '@angular/core/testing';

import { ApiService } from '../api.service';
import { Event } from '../models';
import { EventContextService } from './event-context.service';

interface ApiMock {
  eventsList: ReturnType<typeof vi.fn>;
  settingsGet: ReturnType<typeof vi.fn>;
  settingsSet: ReturnType<typeof vi.fn>;
}

/** Construiește un eveniment de test. */
function event(id: number, name: string): Event {
  return { id, name, date: null, location: null, isEstimated: true };
}

describe('EventContextService', () => {
  let api: ApiMock;
  let service: EventContextService;
  let settings: Record<string, string>;

  beforeEach(() => {
    settings = {};
    api = {
      eventsList: vi.fn().mockResolvedValue([]),
      settingsGet: vi.fn((key: string) => Promise.resolve(settings[key] ?? null)),
      settingsSet: vi.fn((key: string, value: string) => {
        settings[key] = value;
        return Promise.resolve();
      }),
    };
    TestBed.configureTestingModule({
      providers: [{ provide: ApiService, useValue: api }],
    });
    service = TestBed.inject(EventContextService);
  });

  it('pornește fără eveniment selectat', () => {
    expect(service.selectedId()).toBeNull();
    expect(service.hasSelection()).toBe(false);
  });

  it('încarcă evenimentele în semnal', async () => {
    api.eventsList.mockResolvedValue([event(1, 'Cununie'), event(2, 'Nuntă')]);
    await service.load();
    expect(service.events().map((item: Event) => item.name)).toEqual(['Cununie', 'Nuntă']);
  });

  it('selectează un eveniment și persistă cheia last_event_id', async () => {
    api.eventsList.mockResolvedValue([event(1, 'Cununie'), event(2, 'Nuntă')]);
    await service.load();
    service.select(2);
    expect(service.selectedId()).toBe(2);
    expect(service.hasSelection()).toBe(true);
    expect(api.settingsSet).toHaveBeenCalledWith('last_event_id', '2');
  });

  it('restaurează selecția după o închidere anormală, dacă evenimentul există', async () => {
    settings['last_event_id'] = '1';
    api.eventsList.mockResolvedValue([event(1, 'Cununie'), event(2, 'Nuntă')]);
    await service.load();
    expect(service.selectedId()).toBe(1);
    expect(service.hasSelection()).toBe(true);
  });

  it('nu restaurează selecția după o închidere normală', async () => {
    settings['clean_exit'] = 'true';
    settings['last_event_id'] = '1';
    api.eventsList.mockResolvedValue([event(1, 'Cununie')]);
    await service.load();
    expect(service.selectedId()).toBeNull();
    expect(settings['clean_exit']).toBe('false');
  });

  it('nu restaurează un eveniment care nu mai există', async () => {
    settings['last_event_id'] = '99';
    api.eventsList.mockResolvedValue([event(1, 'Cununie')]);
    await service.load();
    expect(service.selectedId()).toBeNull();
  });

  it('tratează o cheie persistată invalidă ca selecție goală', async () => {
    settings['last_event_id'] = 'nu-e-număr';
    api.eventsList.mockResolvedValue([event(1, 'Cununie')]);
    await service.load();
    expect(service.selectedId()).toBeNull();
  });

  it('ignoră un identificator absent din lista încărcată', async () => {
    api.eventsList.mockResolvedValue([event(1, 'Cununie')]);
    await service.load();
    service.select(99);
    expect(service.selectedId()).toBeNull();
  });

  it('golește selecția când evenimentul selectat dispare din listă', async () => {
    api.eventsList.mockResolvedValue([event(1, 'Cununie'), event(2, 'Nuntă')]);
    await service.load();
    service.select(2);
    expect(service.selectedId()).toBe(2);

    api.eventsList.mockResolvedValue([event(1, 'Cununie')]);
    await service.load();
    expect(service.selectedId()).toBeNull();
  });

  it('păstrează selecția cât timp evenimentul există', async () => {
    api.eventsList.mockResolvedValue([event(1, 'Cununie'), event(2, 'Nuntă')]);
    await service.load();
    service.select(1);
    await service.load();
    expect(service.selectedId()).toBe(1);
  });

  it('o eroare la persistarea selecției nu se propagă', async () => {
    api.eventsList.mockResolvedValue([event(1, 'Cununie')]);
    await service.load();
    api.settingsSet.mockRejectedValue(new Error('scriere eșuată'));

    service.select(1);
    service.clear();
    await Promise.resolve();
    await Promise.resolve();

    expect(service.selectedId()).toBeNull();
  });
});
