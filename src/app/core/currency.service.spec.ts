import { TestBed } from '@angular/core/testing';

import { ApiService } from './api.service';
import { CurrencyService } from './currency.service';

interface ApiMock {
  settingsGet: ReturnType<typeof vi.fn>;
}

describe('CurrencyService', () => {
  let api: ApiMock;

  beforeEach(() => {
    api = { settingsGet: vi.fn().mockResolvedValue(null) };
    TestBed.configureTestingModule({ providers: [{ provide: ApiService, useValue: api }] });
  });

  it('pornește pe RON și citește moneda salvată', async () => {
    const service: CurrencyService = TestBed.inject(CurrencyService);
    expect(service.currency()).toBe('RON');

    api.settingsGet.mockResolvedValue('eur');
    await service.load();
    expect(api.settingsGet).toHaveBeenCalledWith('currency');
    expect(service.currency()).toBe('EUR');
  });

  it('revine la RON pentru valori lipsă sau invalide', async () => {
    const service: CurrencyService = TestBed.inject(CurrencyService);

    api.settingsGet.mockResolvedValue('X');
    await service.load();
    expect(service.currency()).toBe('RON');

    api.settingsGet.mockRejectedValue(new Error('indisponibil'));
    await service.load();
    expect(service.currency()).toBe('RON');
  });

  it('schimbă moneda fără a persista', () => {
    const service: CurrencyService = TestBed.inject(CurrencyService);
    service.setCurrency('gbp');
    expect(service.currency()).toBe('GBP');
  });
});
