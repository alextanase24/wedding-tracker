import { ApplicationRef, Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MessageService } from 'primeng/api';
import { providePrimeNG } from 'primeng/config';
import { DialogService as PrimeDialogService } from 'primeng/dynamicdialog';
import { clearMocks, mockIPC } from '@tauri-apps/api/mocks';

import { ApiService } from '../../../core/api.service';
import { RO } from '../../../core/i18n/ro';
import { GiftsStore } from '../../../core/gifts.store';
import { UnsavedChangesService } from '../../../core/services/unsaved-changes.service';
import { THEME_OPTIONS, WEDDING_PRESET } from '../../../core/theme/theme.config';
import { DialogService } from '../../../shared/dialog/dialog.service';
import { cleanupDialogs } from '../../../shared/dialog/testing/dialog-test-cleanup';
import { UnsavedChangesDialog } from '../../../shared/ui/unsaved-changes/unsaved-changes-dialog';
import { GiftDialog, GiftDialogData, GiftFormValue } from './gift-dialog';

beforeEach(() => {
  mockIPC((): unknown[] => []);
});

afterEach(() => {
  clearMocks();
});

/** Gazda testului: montează confirmul de modificări nesalvate. */
@Component({
  selector: 'app-gift-dialog-test-host',
  imports: [UnsavedChangesDialog],
  template: '<app-unsaved-changes-dialog />',
})
class TestHost {}

/** Forma publică a instanței foii de cadou, pentru test. */
type GiftDialogInstance = {
  readonly form: { (): GiftFormValue; set(value: GiftFormValue): void };
  patchForm(patch: Partial<GiftFormValue>): void;
  setGiverMode(mode: 'guest' | 'alt'): void;
  readonly monetary: () => boolean;
  readonly valid: () => boolean;
  submit(): Promise<void>;
};

function apiMock(): Partial<ApiService> {
  return {
    giftsList: vi.fn().mockResolvedValue([]),
    giftsSummary: vi.fn().mockResolvedValue({ moneyTotal: 0, giftsCount: 0 }),
    giftsCreate: vi.fn().mockResolvedValue({ id: 1 }),
    giftsUpdate: vi.fn().mockResolvedValue({ id: 1 }),
    eventsList: vi.fn().mockResolvedValue([]),
    guestsList: vi.fn().mockResolvedValue([]),
    settingsGet: vi.fn().mockResolvedValue(null),
    settingsSet: vi.fn().mockResolvedValue(undefined),
    nomenclatureList: vi.fn().mockResolvedValue([]),
  };
}

describe('GiftDialog - reguli de donator și sumă', () => {
  let fixture: ComponentFixture<TestHost>;
  let api: Partial<ApiService>;

  beforeEach(async () => {
    api = apiMock();
    await TestBed.configureTestingModule({
      imports: [TestHost],
      providers: [
        providePrimeNG({ theme: { preset: WEDDING_PRESET, options: THEME_OPTIONS } }),
        PrimeDialogService,
        MessageService,
        { provide: ApiService, useValue: api },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(TestHost);
    fixture.detectChanges();
  });

  afterEach(async () => {
    await cleanupDialogs();
  });

  /** Lasă microtask-urile și un ciclu de detecție în urmă după o acțiune asincronă. */
  async function flush(): Promise<void> {
    await fixture.whenStable();
    await Promise.resolve();
    await Promise.resolve();
    TestBed.inject(ApplicationRef).tick();
  }

  /** Deschide foaia de creare și întoarce instanța conținutului montat. */
  async function openCreate(): Promise<{ instance: GiftDialogInstance; result: Promise<GiftFormValue | null> }> {
    const result: Promise<GiftFormValue | null> = TestBed.inject(DialogService).open<
      GiftFormValue,
      GiftDialogData
    >(GiftDialog, {
      heading: RO.gifts.createTitle,
      data: { gift: null, defaultEventId: null },
    });
    await fixture.whenStable();
    await flush();
    const map: Map<unknown, { instance: { childComponentType: unknown } }> = (
      TestBed.inject(PrimeDialogService) as unknown as {
        dialogComponentRefMap: Map<unknown, { instance: { childComponentType: unknown } }>;
      }
    ).dialogComponentRefMap;
    const entry = [...map.values()].find(
      (candidate) => candidate.instance.childComponentType === GiftDialog,
    );
    if (!entry) {
      throw new Error('foaia de cadou nu a fost montată');
    }
    const dynamic = entry as unknown as {
      instance: { componentRef?: { instance?: unknown } };
    };
    const content: unknown = dynamic.instance.componentRef?.instance;
    if (content === null || typeof content !== 'object') {
      throw new Error('conținutul foii nu este disponibil');
    }
    return { instance: content as GiftDialogInstance, result };
  }

  it('excluderea reciprocă a donatorului: comutarea golește câmpul celălalt', async () => {
    const { instance, result } = await openCreate();

    instance.patchForm({ guestId: 5, giverName: 'Maria' });
    instance.setGiverMode('alt');
    expect(instance.form().guestId).toBeNull();
    expect(instance.form().giverName).toBe('Maria');

    instance.patchForm({ giverName: 'Ion', guestId: 7 });
    instance.setGiverMode('guest');
    expect(instance.form().giverName).toBeNull();
    expect(instance.form().guestId).toBe(7);

    TestBed.inject(UnsavedChangesService).markClean();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await expect(result).resolves.toBeNull();
  });

  it('tipul monetar cere amount: validitatea și submit-ul resping suma lipsă', async () => {
    const { instance, result } = await openCreate();
    const store = TestBed.inject(GiftsStore);
    (api.nomenclatureList as ReturnType<typeof vi.fn>).mockResolvedValue([
      { id: 1, kind: 'gift_type', code: 'cash', label: 'Plic', color: null, sortOrder: 1, isSystem: true, deletedAt: null, usageCount: 0 },
      { id: 2, kind: 'gift_type', code: 'object', label: 'Obiect', color: null, sortOrder: 2, isSystem: true, deletedAt: null, usageCount: 0 },
    ]);
    await store.load();

    // Tip monetar fără sumă => invalid și submit respins.
    instance.patchForm({ giftTypeId: 1, guestId: 3, amount: null });
    expect(instance.monetary()).toBe(true);
    expect(instance.valid()).toBe(false);
    await instance.submit();
    expect(api.giftsCreate).not.toHaveBeenCalled();

    // Tip monetar cu sumă => valid.
    instance.patchForm({ amount: 50000 });
    expect(instance.valid()).toBe(true);

    // Tip ne-monetar fără sumă => valid.
    instance.patchForm({ giftTypeId: 2, amount: null });
    expect(instance.monetary()).toBe(false);
    expect(instance.valid()).toBe(true);

    TestBed.inject(UnsavedChangesService).markClean();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await expect(result).resolves.toBeNull();
  });
});