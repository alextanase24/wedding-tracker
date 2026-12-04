import { TestBed } from '@angular/core/testing';

import { ConfirmService } from './confirm.service';
import { Dict } from '../i18n/dict';
import { I18nService } from '../i18n/i18n.service';
import { RO } from '../i18n/ro';

describe('ConfirmService', () => {
  let service: ConfirmService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [{ provide: I18nService, useValue: { dict: (): Dict => RO } }],
    });
    service = TestBed.inject(ConfirmService);
  });

  it('confirm re-întoarce promisiunea în curs și nu suprascrie resolver-ul', async () => {
    const p1: Promise<boolean> = service.confirm({ message: 'A' });
    const p2: Promise<boolean> = service.confirm({ message: 'B' });

    expect(p2).toBe(p1);
    expect(service.current()?.message).toBe('A');

    service.resolve(true);

    await expect(p1).resolves.toBe(true);
    await expect(p2).resolves.toBe(true);
  });

  it('după resolve, current e null și o nouă confirm e independentă', async () => {
    const p1: Promise<boolean> = service.confirm({ message: 'A' });
    service.resolve(false);
    await expect(p1).resolves.toBe(false);

    expect(service.current()).toBeNull();

    const p2: Promise<boolean> = service.confirm({ message: 'C' });
    expect(p2).not.toBe(p1);
    expect(service.current()?.message).toBe('C');

    service.resolve(true);
    await expect(p2).resolves.toBe(true);
  });
});
