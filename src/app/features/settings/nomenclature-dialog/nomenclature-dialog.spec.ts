import { ApplicationRef, Component, inject } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MessageService } from 'primeng/api';
import { providePrimeNG } from 'primeng/config';
import { DialogService as PrimeDialogService } from 'primeng/dynamicdialog';

import { ApiService } from '../../../core/api.service';
import { RO } from '../../../core/i18n/ro';
import { THEME_OPTIONS, WEDDING_PRESET } from '../../../core/theme/theme.config';
import { DialogService } from '../../../shared/dialog/dialog.service';
import { cleanupDialogs } from '../../../shared/dialog/testing/dialog-test-cleanup';
import { NomenclatureDialog, NomenclatureDialogData } from './nomenclature-dialog';

/** Gazda testului: deschide foaia unei valori de nomenclator. */
@Component({ selector: 'app-nomd-test-host', template: '' })
class TestHost {
  private readonly dialogs: DialogService = inject(DialogService);

  open(): Promise<boolean | null> {
    return this.dialogs.open<boolean, NomenclatureDialogData>(NomenclatureDialog, {
      heading: 'Valoare',
      data: { kind: 'side', value: null },
    });
  }
}

describe('NomenclatureDialog - conținut montat prin DialogService', () => {
  let fixture: ComponentFixture<TestHost>;

  /** Lasă microtask-urile și un ciclu de detecție în urmă după o acțiune asincronă. */
  async function flush(): Promise<void> {
    await fixture.whenStable();
    await Promise.resolve();
    await Promise.resolve();
    TestBed.inject(ApplicationRef).tick();
  }

  /** Butonul din subsolul foii, după textul afișat. */
  function sheetButton(text: string): HTMLButtonElement | null {
    return (
      [...document.querySelectorAll<HTMLButtonElement>('.wt-sheet__actions .wt-button')].find(
        (button: HTMLButtonElement) => (button.textContent ?? '').includes(text),
      ) ?? null
    );
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [TestHost],
      providers: [
        providePrimeNG({ theme: { preset: WEDDING_PRESET, options: THEME_OPTIONS } }),
        PrimeDialogService,
        MessageService,
        {
          provide: ApiService,
          useValue: {
            nomenclatureList: vi.fn().mockResolvedValue([]),
            nomenclatureCreate: vi.fn().mockResolvedValue({ id: 1 }),
          },
        },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(TestHost);
    fixture.detectChanges();
  });

  afterEach(async () => {
    await cleanupDialogs();
  });

  it('Salvează e dezactivat fără etichetă și activ după completare', async () => {
    void fixture.componentInstance.open();
    await vi.waitFor(() => expect(document.getElementById('wt-nomd-label')).not.toBeNull());
    await flush();

    expect(sheetButton(RO.dialog.save)?.disabled).toBe(true);

    const label: HTMLInputElement = document.getElementById('wt-nomd-label') as HTMLInputElement;
    label.value = 'Nași';
    label.dispatchEvent(new Event('input'));
    await flush();

    expect(sheetButton(RO.dialog.save)?.disabled).toBe(false);
  });

  it('culoarea invalidă e marcată pe câmp și anunțată cu role alert', async () => {
    void fixture.componentInstance.open();
    await vi.waitFor(() => expect(document.getElementById('wt-nomd-label')).not.toBeNull());

    const hex: HTMLInputElement | null =
      document.querySelector<HTMLInputElement>('.wt-nomd__hex input');
    expect(hex).not.toBeNull();
    if (!hex) {
      return;
    }
    hex.value = '#zzz';
    hex.dispatchEvent(new Event('input'));
    await flush();

    expect(hex.getAttribute('aria-invalid')).toBe('true');
    expect(hex.getAttribute('aria-describedby')).toBe('wt-nomd-color-error');
    const error: HTMLElement | null = document.querySelector<HTMLElement>('#wt-nomd-color-error');
    expect(error?.getAttribute('role')).toBe('alert');
  });
});
