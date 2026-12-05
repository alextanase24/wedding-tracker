import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ApiService } from '../../core/api.service';
import { UpdateInfo } from '../../core/app-info';
import { RO } from '../../core/i18n/ro';
import {
  UpdateError,
  UpdateProgress,
  UpdateService,
} from '../../core/services/update.service';
import { UpdateDialog } from './update-dialog';

interface UpdateStub {
  available: ReturnType<typeof vi.fn>;
  installing: ReturnType<typeof vi.fn>;
  progress: ReturnType<typeof vi.fn>;
  lastError: ReturnType<typeof vi.fn>;
  dialogOpen: ReturnType<typeof vi.fn>;
  install: ReturnType<typeof vi.fn>;
  closeDialog: ReturnType<typeof vi.fn>;
}

const INFO: UpdateInfo = { version: '0.10.0', notes: 'Fix pentru rapoarte' };

describe('UpdateDialog', () => {
  let updates: UpdateStub;

  beforeEach(() => {
    updates = {
      available: vi.fn().mockReturnValue(INFO),
      installing: vi.fn().mockReturnValue(false),
      progress: vi.fn().mockReturnValue(null),
      lastError: vi.fn().mockReturnValue(null),
      dialogOpen: vi.fn().mockReturnValue(true),
      install: vi.fn().mockResolvedValue(true),
      closeDialog: vi.fn(),
    };

    TestBed.configureTestingModule({
      providers: [
        { provide: ApiService, useValue: { settingsGet: vi.fn(), settingsSet: vi.fn() } },
        { provide: UpdateService, useValue: updates },
      ],
    });
  });

  function render(): ComponentFixture<UpdateDialog> {
    const fixture: ComponentFixture<UpdateDialog> = TestBed.createComponent(UpdateDialog);
    fixture.detectChanges();
    return fixture;
  }

  function buttonByText(fixture: ComponentFixture<UpdateDialog>, text: string): HTMLButtonElement {
    const host: HTMLElement = fixture.nativeElement as HTMLElement;
    const buttons: HTMLButtonElement[] = Array.from(host.querySelectorAll<HTMLButtonElement>('button'));
    const found: HTMLButtonElement | undefined = buttons.find((item: HTMLButtonElement) =>
      item.textContent?.includes(text),
    );
    if (!found) throw new Error(`Butonul „${text}” lipsește`);
    return found;
  }

  it('afișează versiunea și notele din available()', () => {
    const fixture: ComponentFixture<UpdateDialog> = render();
    const text: string = fixture.nativeElement.textContent;
    expect(text).toContain('0.10.0');
    expect(text).toContain('Fix pentru rapoarte');
    const chip: HTMLElement | null = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(
      '.wt-update__chip',
    );
    expect(chip?.textContent?.trim()).toBe('v0.10.0');
  });

  it('butonul „Descarcă și instalează" apelează install()', () => {
    const fixture: ComponentFixture<UpdateDialog> = render();
    buttonByText(fixture, 'Descarcă și instalează').click();
    expect(updates.install).toHaveBeenCalledTimes(1);
  });

  it('butonul e dezactivat cât installing() e true', () => {
    updates.installing.mockReturnValue(true);
    const fixture: ComponentFixture<UpdateDialog> = render();
    expect(buttonByText(fixture, 'Se instalează').disabled).toBe(true);
  });

  it('cu progress()?.percent === 42 apare „42%"', () => {
    const progress: UpdateProgress = { percent: 42, downloaded: 420, total: 1000 };
    updates.installing.mockReturnValue(true);
    updates.progress.mockReturnValue(progress);
    const fixture: ComponentFixture<UpdateDialog> = render();
    expect(fixture.nativeElement.textContent).toContain('42%');
  });

  it('cu percent === null apare textul cu bytes, nu „0%"', () => {
    const progress: UpdateProgress = { percent: null, downloaded: 50, total: null };
    updates.installing.mockReturnValue(true);
    updates.progress.mockReturnValue(progress);
    const fixture: ComponentFixture<UpdateDialog> = render();
    const text: string = fixture.nativeElement.textContent;
    expect(text).toContain('50 B');
    expect(text).not.toContain('0%');
  });

  it('cu lastError()?.code === install apare mesajul de eroare', () => {
    const error: UpdateError = { at: 1_786_000_000_000, code: 'install' };
    updates.lastError.mockReturnValue(error);
    const fixture: ComponentFixture<UpdateDialog> = render();
    expect(fixture.nativeElement.textContent).toContain(RO.update.dialog.error);
  });

  it('„Mai târziu" apelează closeDialog()', () => {
    const fixture: ComponentFixture<UpdateDialog> = render();
    buttonByText(fixture, 'Mai târziu').click();
    expect(updates.closeDialog).toHaveBeenCalledTimes(1);
  });

  function panelOf(fixture: ComponentFixture<UpdateDialog>): HTMLElement {
    const host: HTMLElement = fixture.nativeElement as HTMLElement;
    const panel: HTMLElement | null = host.querySelector<HTMLElement>('[role="dialog"]');
    if (!panel) throw new Error('Panoul dialogului lipsește');
    return panel;
  }

  function pressKey(target: HTMLElement, key: string, shiftKey = false): KeyboardEvent {
    const event = new KeyboardEvent('keydown', {
      key,
      shiftKey,
      bubbles: true,
      cancelable: true,
    });
    target.dispatchEvent(event);
    return event;
  }

  it('ignoră Escape cât timp installing() e true', () => {
    updates.installing.mockReturnValue(true);
    const fixture: ComponentFixture<UpdateDialog> = render();
    pressKey(panelOf(fixture), 'Escape');
    expect(updates.closeDialog).not.toHaveBeenCalled();
  });

  it('Escape închide dialogul când nu se instalează', () => {
    const fixture: ComponentFixture<UpdateDialog> = render();
    pressKey(panelOf(fixture), 'Escape');
    expect(updates.closeDialog).toHaveBeenCalledTimes(1);
  });

  it('„Mai târziu" e dezactivat cât installing() e true', () => {
    updates.installing.mockReturnValue(true);
    const fixture: ComponentFixture<UpdateDialog> = render();
    expect(buttonByText(fixture, 'Mai târziu').disabled).toBe(true);
  });

  it('statusul progresului e anunțat prin aria-live="polite"', () => {
    updates.installing.mockReturnValue(true);
    const fixture: ComponentFixture<UpdateDialog> = render();
    const status: HTMLElement | null = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(
      '.wt-update__status',
    );
    expect(status).not.toBeNull();
    expect(status?.getAttribute('aria-live')).toBe('polite');
    expect(status?.getAttribute('role')).toBe('status');
  });
});

describe('UpdateDialog focus trap', () => {
  let updates: UpdateStub;
  let fixture: ComponentFixture<UpdateDialog>;

  beforeEach(() => {
    updates = {
      available: vi.fn().mockReturnValue(INFO),
      installing: vi.fn().mockReturnValue(false),
      progress: vi.fn().mockReturnValue(null),
      lastError: vi.fn().mockReturnValue(null),
      dialogOpen: vi.fn().mockReturnValue(true),
      install: vi.fn().mockResolvedValue(true),
      closeDialog: vi.fn(),
    };

    TestBed.configureTestingModule({
      providers: [
        { provide: ApiService, useValue: { settingsGet: vi.fn(), settingsSet: vi.fn() } },
        { provide: UpdateService, useValue: updates },
      ],
    });

    fixture = TestBed.createComponent(UpdateDialog);
    fixture.detectChanges();
    document.body.appendChild(fixture.nativeElement as HTMLElement);
  });

  afterEach(() => {
    (fixture.nativeElement as HTMLElement).remove();
    TestBed.resetTestingModule();
  });

  function focusable(text: string): HTMLButtonElement {
    const host: HTMLElement = fixture.nativeElement as HTMLElement;
    const buttons: HTMLButtonElement[] = Array.from(host.querySelectorAll<HTMLButtonElement>('button'));
    const found: HTMLButtonElement | undefined = buttons.find((item: HTMLButtonElement) =>
      item.textContent?.includes(text),
    );
    if (!found) throw new Error(`Butonul „${text}” lipsește`);
    return found;
  }

  function pressKey(target: HTMLElement, key: string, shiftKey = false): KeyboardEvent {
    const event = new KeyboardEvent('keydown', {
      key,
      shiftKey,
      bubbles: true,
      cancelable: true,
    });
    target.dispatchEvent(event);
    return event;
  }

  it('Tab din ultimul buton aduce focusul la primul', () => {
    const last: HTMLButtonElement = focusable('Descarcă și instalează');
    last.focus();
    const event: KeyboardEvent = pressKey(last, 'Tab');
    expect(event.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(focusable('Mai târziu'));
  });

  it('Shift+Tab din primul buton aduce focusul la ultimul', () => {
    const first: HTMLButtonElement = focusable('Mai târziu');
    first.focus();
    pressKey(first, 'Tab', true);
    expect(document.activeElement).toBe(focusable('Descarcă și instalează'));
  });

  it('Tab când focusul e pe panou intră pe primul element focusabil', () => {
    const host: HTMLElement = fixture.nativeElement as HTMLElement;
    const panel: HTMLElement | null = host.querySelector<HTMLElement>('[role="dialog"]');
    if (!panel) throw new Error('Panoul dialogului lipsește');
    panel.focus();
    pressKey(panel, 'Tab');
    expect(document.activeElement).toBe(focusable('Mai târziu'));
  });
});
