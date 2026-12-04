import { TestBed } from '@angular/core/testing';

import { ApiService } from './api.service';
import { UiScaleService } from './ui-scale.service';

interface ApiMock {
  settingsGet: ReturnType<typeof vi.fn>;
  settingsSet: ReturnType<typeof vi.fn>;
}

describe('UiScaleService', () => {
  let api: ApiMock;

  beforeEach(() => {
    api = {
      settingsGet: vi.fn().mockResolvedValue(null),
      settingsSet: vi.fn().mockResolvedValue(undefined),
    };
    TestBed.configureTestingModule({
      providers: [{ provide: ApiService, useValue: api }],
    });
  });

  afterEach(() => {
    document.documentElement.style.fontSize = '';
  });

  it('folosește 100% implicit, fără stil inline pe rădăcină', async () => {
    const service: UiScaleService = TestBed.inject(UiScaleService);
    await service.load();

    expect(service.scale()).toBe(100);
    expect(document.documentElement.style.fontSize).toBe('');
  });

  it('încarcă valorile numerice persistate', async () => {
    api.settingsGet.mockResolvedValue(JSON.stringify(130));
    const service: UiScaleService = TestBed.inject(UiScaleService);
    await service.load();

    expect(service.scale()).toBe(130);
    expect(document.documentElement.style.fontSize).toBe('130%');
  });

  it('încarcă valorile legacy 90, 100 și 110', async () => {
    for (const legacy of [90, 100, 110]) {
      api.settingsGet.mockResolvedValue(JSON.stringify(legacy));
      const service: UiScaleService = TestBed.inject(UiScaleService);
      await service.load();
      expect(service.scale()).toBe(legacy);
    }
  });

  it('limitează valorile persistate în afara intervalului', async () => {
    api.settingsGet.mockResolvedValue(JSON.stringify(10));
    const low: UiScaleService = TestBed.inject(UiScaleService);
    await low.load();
    expect(low.scale()).toBe(50);

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [{ provide: ApiService, useValue: api }] });
    api.settingsGet.mockResolvedValue(JSON.stringify(999));
    const high: UiScaleService = TestBed.inject(UiScaleService);
    await high.load();
    expect(high.scale()).toBe(200);
  });

  it('revine la 100% pentru valori non-numerice sau lipsă', async () => {
    for (const raw of ['"abc"', 'null']) {
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({ providers: [{ provide: ApiService, useValue: api }] });
      api.settingsGet.mockResolvedValue(raw);
      const service: UiScaleService = TestBed.inject(UiScaleService);
      await service.load();
      expect(service.scale()).toBe(100);
    }
  });

  it('setScale aplică imediat și persistă sub cheia scale', async () => {
    const service: UiScaleService = TestBed.inject(UiScaleService);
    await service.load();

    service.setScale(90);

    expect(service.scale()).toBe(90);
    expect(document.documentElement.style.fontSize).toBe('90%');
    expect(api.settingsSet).toHaveBeenCalledWith('scale', '90');
  });

  it('setScale limitează valorile în afara intervalului', () => {
    const service: UiScaleService = TestBed.inject(UiScaleService);

    service.setScale(20);
    expect(service.scale()).toBe(50);

    service.setScale(400);
    expect(service.scale()).toBe(200);
    expect(document.documentElement.style.fontSize).toBe('200%');
  });

  it('reset revine la 100% și curăță stilul inline', () => {
    const service: UiScaleService = TestBed.inject(UiScaleService);
    service.setScale(110);

    service.reset();

    expect(service.scale()).toBe(100);
    expect(document.documentElement.style.fontSize).toBe('');
    expect(api.settingsSet).toHaveBeenLastCalledWith('scale', '100');
  });

  it('snapScale rotunjește la cel mai apropiat multiplu de 10, în limite', () => {
    const service: UiScaleService = TestBed.inject(UiScaleService);

    expect(service.snapScale(95)).toBe(100);
    expect(service.snapScale(94)).toBe(90);
    expect(service.snapScale(52)).toBe(50);
    expect(service.snapScale(999)).toBe(200);
  });
});
