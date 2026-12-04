import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { providePrimeNG } from 'primeng/config';
import { DialogService as PrimeDialogService } from 'primeng/dynamicdialog';

import { THEME_OPTIONS, WEDDING_PRESET } from '../../core/theme/theme.config';
import { injectDialogData, injectDialogRef } from './dialog-ref';
import { DialogService } from './dialog.service';
import { cleanupDialogs } from './testing/dialog-test-cleanup';

/** Payload-ul întors de conținutul de test la salvare. */
interface TestPayload {
  readonly name: string;
}

/** Datele injectate în conținutul de test. */
interface TestData {
  readonly seed: number;
}

@Component({
  selector: 'app-test-dialog-content',
  template: `
    <span class="test-seed">{{ seed }}</span>
    <button type="button" class="test-close" (click)="save()">Salvează</button>
    <button type="button" class="test-cancel" (click)="cancel()">Anulează</button>
  `,
})
class TestContent {
  private readonly ref = injectDialogRef<TestPayload>();
  private readonly data = injectDialogData<TestData>();

  /** Valoarea din config, afișată pentru aserțiunea de injectare. */
  get seed(): number | null {
    return this.data?.seed ?? null;
  }

  /** Închide dialogul cu payload-ul de test. */
  save(): void {
    void this.ref.close({ name: 'Ana' });
  }

  /** Închide dialogul fără payload. */
  cancel(): void {
    void this.ref.cancel();
  }
}

@Component({
  selector: 'app-test-dialog-host',
  template: '',
})
class TestHost {}

describe('DialogService', () => {
  let dialogs: DialogService;
  let fixture: ComponentFixture<TestHost>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [TestHost],
      providers: [
        providePrimeNG({ theme: { preset: WEDDING_PRESET, options: THEME_OPTIONS } }),
        PrimeDialogService,
      ],
    }).compileComponents();
    dialogs = TestBed.inject(DialogService);
    fixture = TestBed.createComponent(TestHost);
    fixture.detectChanges();
  });

  afterEach(async () => {
    await cleanupDialogs();
  });

  /** Caută un element în DOM-ul dialogului și îl apasă. */
  function click(selector: string): void {
    const element = document.querySelector<HTMLElement>(selector);
    expect(element).not.toBeNull();
    element?.click();
  }

  it('open() se rezolvă cu payload-ul reținut la închiderea reală', async () => {
    const result = dialogs.open<TestPayload, TestData>(TestContent, {
      heading: 'Titlu',
      data: { seed: 1 },
    });
    await fixture.whenStable();

    click('.test-close');

    await expect(result).resolves.toEqual({ name: 'Ana' });
  });

  it('open() se rezolvă null la cancel', async () => {
    const result = dialogs.open<TestPayload, TestData>(TestContent, {
      heading: 'Titlu',
      data: { seed: 1 },
    });
    await fixture.whenStable();

    click('.test-cancel');

    await expect(result).resolves.toBeNull();
  });

  it('promisiunea nu se rezolvă la mount, ci doar la închidere', async () => {
    let settled = false;
    const result = dialogs.open<TestPayload, TestData>(TestContent, {
      heading: 'Titlu',
      data: { seed: 1 },
    });
    void result.then(() => {
      settled = true;
    });
    await fixture.whenStable();

    expect(settled).toBe(false);
    expect(document.querySelector('.p-dialog')).not.toBeNull();

    click('.test-cancel');
    await result;
  });

  it('o a doua open() cu aceeași componentă se rezolvă null și nu creează al doilea dialog', async () => {
    const first = dialogs.open<TestPayload, TestData>(TestContent, {
      heading: 'Titlu',
      data: { seed: 1 },
    });
    await fixture.whenStable();

    const second = dialogs.open<TestPayload, TestData>(TestContent, {
      heading: 'Titlu',
      data: { seed: 1 },
    });

    await expect(second).resolves.toBeNull();
    expect(document.querySelectorAll('.p-dialog').length).toBe(1);

    click('.test-close');
    await first;
  });

  it('injectDialogData() primește data din config', async () => {
    const result = dialogs.open<TestPayload, TestData>(TestContent, {
      heading: 'Titlu',
      data: { seed: 1 },
    });
    await fixture.whenStable();

    expect(document.querySelector('.test-seed')?.textContent?.trim()).toBe('1');

    click('.test-cancel');
    await result;
  });
});
