import { Signal, WritableSignal, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ConnectivityError, ConnectivityService } from '../../../core/services/connectivity.service';
import { I18nService } from '../../../core/i18n/i18n.service';
import { RO } from '../../../core/i18n/ro';
import { ConnectivityBanner } from './connectivity-banner';

describe('ConnectivityBanner', () => {
  let online: WritableSignal<boolean>;
  let lastError: WritableSignal<ConnectivityError | null>;
  let testNow: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    online = signal<boolean>(true);
    lastError = signal<ConnectivityError | null>(null);
    testNow = vi.fn().mockResolvedValue(true);

    TestBed.configureTestingModule({
      providers: [
        {
          provide: ConnectivityService,
          useValue: {
            isOnline: online.asReadonly() as Signal<boolean>,
            lastError: lastError.asReadonly() as Signal<ConnectivityError | null>,
            testNow,
          },
        },
        { provide: I18nService, useValue: { dict: signal(RO) } },
      ],
    });
  });

  function render(): ComponentFixture<ConnectivityBanner> {
    const fixture: ComponentFixture<ConnectivityBanner> =
      TestBed.createComponent(ConnectivityBanner);
    fixture.detectChanges();
    return fixture;
  }

  it('nu randează nimic când conexiunea e activă', () => {
    const fixture: ComponentFixture<ConnectivityBanner> = render();
    expect(fixture.nativeElement.querySelector('.wt-conn-banner')).toBeNull();
  });

  it('randează titlul și motivul HTTP când e offline', () => {
    online.set(false);
    lastError.set({ at: 1, code: 'http', status: 403 });
    const fixture: ComponentFixture<ConnectivityBanner> = render();

    const banner: HTMLElement | null = fixture.nativeElement.querySelector('.wt-conn-banner');
    const text: string = banner?.textContent ?? '';
    expect(banner?.getAttribute('role')).toBe('alert');
    expect(text).toContain('Conexiunea a eșuat');
    expect(text).toContain('HTTP 403');
  });

  it('apelează testNow la „Reîncearcă"', async () => {
    online.set(false);
    const fixture: ComponentFixture<ConnectivityBanner> = render();

    const button: HTMLButtonElement | null =
      fixture.nativeElement.querySelector('.wt-conn-banner__retry');
    button?.click();
    await fixture.whenStable();

    expect(testNow).toHaveBeenCalled();
  });

  it('dezactivează butonul cât timp testNow este în curs', async () => {
    online.set(false);
    let resolveRetry: (value: boolean) => void = () => undefined;
    testNow.mockReturnValue(
      new Promise<boolean>((resolve: (value: boolean) => void) => {
        resolveRetry = resolve;
      }),
    );
    const fixture: ComponentFixture<ConnectivityBanner> = render();

    const button: HTMLButtonElement | null =
      fixture.nativeElement.querySelector('.wt-conn-banner__retry');
    button?.click();
    fixture.detectChanges();
    expect(button?.disabled).toBe(true);

    resolveRetry(false);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(button?.disabled).toBe(false);
  });
});
