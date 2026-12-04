import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { providePrimeNG } from 'primeng/config';

import { ApiService } from '../../core/api.service';
import { APP_VERSION } from '../../core/app-version';
import { BUILD_TIME_TOKEN } from '../../core/build-info';
import { ConnectivityError, ConnectivityService } from '../../core/services/connectivity.service';
import { ToastService } from '../../core/services/toast.service';
import { UpdateService } from '../../core/services/update.service';
import { THEME_OPTIONS, WEDDING_PRESET } from '../../core/theme/theme.config';
import { SettingsConnection } from './settings-connection';

const BUILD_TIME_FIXTURE: string = '2026-12-05T10:30:00.000Z';

/** Forma locală așteptată a mărcii de timp, calculată independent de fusul orar. */
const BUILD_STAMP: string = (() => {
  const date: Date = new Date(BUILD_TIME_FIXTURE);
  const pad = (value: number): string => String(value).padStart(2, '0');
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
})();

interface ConnectivityStub {
  isOnline: ReturnType<typeof vi.fn>;
  lastCheckAt: ReturnType<typeof vi.fn>;
  lastSuccessAt: ReturnType<typeof vi.fn>;
  lastError: ReturnType<typeof vi.fn>;
  testNow: ReturnType<typeof vi.fn>;
}

interface UpdateStub {
  lastCheckAt: ReturnType<typeof vi.fn>;
  lastError: ReturnType<typeof vi.fn>;
  available: ReturnType<typeof vi.fn>;
  check: ReturnType<typeof vi.fn>;
  openDialog: ReturnType<typeof vi.fn>;
}

describe('SettingsConnection', () => {
  let connectivity: ConnectivityStub;
  let updates: UpdateStub;
  let toast: { success: ReturnType<typeof vi.fn>; error: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    connectivity = {
      isOnline: vi.fn().mockReturnValue(true),
      lastCheckAt: vi.fn().mockReturnValue(1_786_000_000_000),
      lastSuccessAt: vi.fn().mockReturnValue(1_786_000_000_000),
      lastError: vi.fn().mockReturnValue(null),
      testNow: vi.fn().mockResolvedValue(true),
    };
    updates = {
      lastCheckAt: vi.fn().mockReturnValue(null),
      lastError: vi.fn().mockReturnValue(null),
      available: vi.fn().mockReturnValue(null),
      check: vi.fn().mockResolvedValue(true),
      openDialog: vi.fn(),
    };
    toast = { success: vi.fn(), error: vi.fn() };

    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        providePrimeNG({ theme: { preset: WEDDING_PRESET, options: THEME_OPTIONS } }),
        { provide: ApiService, useValue: { settingsGet: vi.fn(), settingsSet: vi.fn() } },
        { provide: BUILD_TIME_TOKEN, useValue: BUILD_TIME_FIXTURE },
        { provide: ConnectivityService, useValue: connectivity },
        { provide: UpdateService, useValue: updates },
        { provide: ToastService, useValue: toast },
      ],
    });
  });

  /** Montează componenta cu starea curentă a dublurilor. */
  function render(): ComponentFixture<SettingsConnection> {
    const fixture: ComponentFixture<SettingsConnection> = TestBed.createComponent(
      SettingsConnection,
    );
    fixture.detectChanges();
    return fixture;
  }

  it('afișează versiunea aplicației și data build-ului', () => {
    const fixture = render();
    const text: string = fixture.nativeElement.textContent ?? '';

    expect(text).toContain(APP_VERSION);
    expect(text).toContain(BUILD_STAMP);
    expect(text).toContain('Versiunea aplicației');
  });

  it('afișează starea conectat', () => {
    const fixture = render();
    const tag: HTMLElement = fixture.nativeElement.querySelector('p-tag');

    expect(tag.textContent).toContain('Conectat');
    expect(tag.classList.contains('p-tag-success')).toBe(true);
  });

  it('afișează motivul ultimei erori HTTP 403', () => {
    const error: ConnectivityError = { at: 1, code: 'http', status: 403 };
    connectivity.lastError.mockReturnValue(error);
    connectivity.isOnline.mockReturnValue(false);

    const fixture = render();

    expect(fixture.nativeElement.textContent).toContain('HTTP 403');
  });

  it('apelează testNow la buton și afișează toast de succes', async () => {
    const fixture = render();
    const button: HTMLButtonElement = fixture.nativeElement.querySelector(
      '.wt-settings__actions button',
    );
    button.click();
    await fixture.whenStable();

    expect(connectivity.testNow).toHaveBeenCalledTimes(1);
    expect(toast.success).toHaveBeenCalledTimes(1);
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('afișează spinner doar cât timp testul rulează', async () => {
    let resolveTest!: (value: boolean) => void;
    connectivity.testNow.mockReturnValue(
      new Promise<boolean>((resolve: (value: boolean) => void) => {
        resolveTest = resolve;
      }),
    );
    const fixture = render();
    const button: HTMLButtonElement = fixture.nativeElement.querySelector(
      '.wt-settings__actions button',
    );
    const icon = (): HTMLElement | null =>
      fixture.nativeElement.querySelector('.wt-settings__actions button i');

    button.click();
    fixture.detectChanges();
    expect(icon()?.classList.contains('pi-spin')).toBe(true);

    resolveTest(true);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(icon()?.classList.contains('pi-spin')).toBe(false);
  });

  it('afișează toast de eroare când testul eșuează', async () => {
    connectivity.testNow.mockResolvedValue(false);
    const fixture = render();
    const button: HTMLButtonElement = fixture.nativeElement.querySelector(
      '.wt-settings__actions button',
    );
    button.click();
    await fixture.whenStable();

    expect(toast.error).toHaveBeenCalledTimes(1);
    expect(toast.success).not.toHaveBeenCalled();
  });

  it('afișează motivul instalării eșuate la verificarea de actualizări', () => {
    updates.lastError.mockReturnValue({ at: 1, code: 'install' });

    const fixture = render();

    expect(fixture.nativeElement.textContent).toContain('Instalarea a eșuat');
  });

  it('afișează motivul HTTP 403 la verificarea de actualizări', () => {
    updates.lastError.mockReturnValue({ at: 1, code: 'http', status: 403 });

    const fixture = render();

    expect(fixture.nativeElement.textContent).toContain('HTTP 403');
  });

  it('apelează check(true) la butonul „Verifică acum” și afișează toast de succes', async () => {
    const fixture = render();
    const buttons: HTMLButtonElement[] = Array.from(
      fixture.nativeElement.querySelectorAll('.wt-settings__actions button'),
    );
    const button: HTMLButtonElement = buttons[buttons.length - 1];
    button.click();
    await fixture.whenStable();

    expect(updates.check).toHaveBeenCalledWith(true);
    expect(toast.success).toHaveBeenCalledTimes(1);
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('cu update disponibil butonul „Descarcă și instalează” deschide dialogul', () => {
    updates.available.mockReturnValue({ version: '0.10.0', notes: 'fix' });

    const fixture = render();
    const buttons: HTMLButtonElement[] = Array.from(
      fixture.nativeElement.querySelectorAll('.wt-settings__actions button'),
    );
    const button: HTMLButtonElement = buttons[buttons.length - 1] as HTMLButtonElement;
    expect(button.textContent).toContain('Descarcă și instalează');
    button.click();

    expect(updates.openDialog).toHaveBeenCalledTimes(1);
    expect(updates.check).not.toHaveBeenCalled();
  });
});
