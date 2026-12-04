import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { CdkDragDrop, CdkDropList } from '@angular/cdk/drag-drop';
import { provideRouter } from '@angular/router';
import { MessageService } from 'primeng/api';
import { providePrimeNG } from 'primeng/config';
import { DynamicDialogConfig } from 'primeng/dynamicdialog';

import { Nomenclature } from '../../core/models';
import { NomenclatureStore } from '../../core/nomenclature.store';
import { ConfirmService } from '../../core/services/confirm.service';
import { THEME_OPTIONS, WEDDING_PRESET } from '../../core/theme/theme.config';
import { DialogService } from '../../shared/dialog/dialog.service';
import { DragReorder } from '../../shared/ui/drag-reorder/drag-reorder';
import { NomenclatureDeleteDialog } from './nomenclature-delete-dialog/nomenclature-delete-dialog';
import { NomenclatureDialog } from './nomenclature-dialog/nomenclature-dialog';
import { SettingsNomenclatures } from './settings-nomenclatures';

/** Rândurile de test, pe tipuri; `side` rămâne gol pentru starea fără valori. */
const ROWS: Record<string, Nomenclature[]> = {
  invitation_status: [
    {
      id: 1,
      kind: 'invitation_status',
      code: 'family',
      label: 'Familie',
      color: '#16a34a',
      sortOrder: 0,
      isSystem: true,
      deletedAt: null,
      usageCount: 3,
    },
    {
      id: 2,
      kind: 'invitation_status',
      code: 'friends',
      label: 'Prieten',
      color: null,
      sortOrder: 1,
      isSystem: false,
      deletedAt: null,
      usageCount: 0,
    },
    {
      id: 3,
      kind: 'invitation_status',
      code: 'colleagues',
      label: 'Coleg',
      color: '#0ea5e9',
      sortOrder: 2,
      isSystem: false,
      deletedAt: null,
      usageCount: 5,
    },
  ],
  side: [],
};

/** Store mock cu semnale stabile per tip și mutări înregistrate. */
function mockStore(
  rowsByKind: Record<string, Nomenclature[]> = ROWS,
): NomenclatureStore {
  const cache = new Map<string, ReturnType<typeof signal<Nomenclature[]>>>();
  return {
    values: (kind: string) => {
      if (!cache.has(kind)) {
        cache.set(kind, signal<Nomenclature[]>(rowsByKind[kind] ?? []));
      }
      return (cache.get(kind) as ReturnType<typeof signal<Nomenclature[]>>).asReadonly();
    },
    loading: signal(false).asReadonly(),
    error: signal(null).asReadonly(),
    revision: signal(0).asReadonly(),
    load: vi.fn().mockResolvedValue(undefined),
    loadAll: vi.fn().mockResolvedValue(undefined),
    create: vi.fn().mockResolvedValue(true),
    update: vi.fn().mockResolvedValue(true),
    remove: vi.fn().mockResolvedValue(true),
    reassignAndDelete: vi.fn().mockResolvedValue(true),
    move: vi.fn().mockResolvedValue(true),
    reorderOptimistic: vi.fn().mockResolvedValue(true),
    clearError: vi.fn(),
  } as unknown as NomenclatureStore;
}

/** Găsește butonul de acțiune al unui rând după eticheta accesibilă. */
function actionButton(el: HTMLElement, ariaLabel: string, rowText: string): HTMLButtonElement {
  const row: HTMLElement | null =
    (Array.from(el.querySelectorAll<HTMLElement>('tbody tr')).find((tr) =>
      (tr.textContent ?? '').includes(rowText),
    ) as HTMLElement | null) ?? null;
  expect(row).not.toBeNull();
  const button: HTMLButtonElement | null =
    (Array.from(row?.querySelectorAll<HTMLButtonElement>('button') ?? []).find(
      (btn) => btn.getAttribute('aria-label') === ariaLabel,
    ) as HTMLButtonElement | null) ?? null;
  expect(button).not.toBeNull();
  return button as HTMLButtonElement;
}

describe('SettingsNomenclatures', () => {
  let store: NomenclatureStore;
  let dialogs: { open: ReturnType<typeof vi.fn> };
  let confirmSrv: { confirm: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    store = mockStore();
    dialogs = { open: vi.fn().mockResolvedValue(null) };
    confirmSrv = { confirm: vi.fn().mockResolvedValue(true) };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        providePrimeNG({ theme: { preset: WEDDING_PRESET, options: THEME_OPTIONS } }),
        MessageService,
        { provide: NomenclatureStore, useValue: store },
        { provide: DialogService, useValue: dialogs },
        { provide: ConfirmService, useValue: confirmSrv },
      ],
    });
  });

  it('randează tipurile din registru și valorile tipului activ', () => {
    const fixture: ComponentFixture<SettingsNomenclatures> =
      TestBed.createComponent(SettingsNomenclatures);
    fixture.detectChanges();

    const el: HTMLElement = fixture.nativeElement;
    const kindButtons: HTMLElement[] = Array.from(el.querySelectorAll('.wt-nom__kind'));
    expect(kindButtons.length).toBe(14);
    expect(
      kindButtons.some((btn) => (btn.textContent ?? '').includes('Statusuri invitație')),
    ).toBe(true);

    const labels: string[] = Array.from(el.querySelectorAll('tbody tr')).map(
      (tr) => tr.textContent ?? '',
    );
    expect(labels).toHaveLength(3);
    expect(labels[0]).toContain('Familie');
    expect(labels[1]).toContain('Prieten');
    expect(labels.join(' ')).toContain('Folosită de 3');
  });

  it('rândul de sistem are Șterge dezactivat și textul de ajutor vizibil', () => {
    const fixture: ComponentFixture<SettingsNomenclatures> =
      TestBed.createComponent(SettingsNomenclatures);
    fixture.detectChanges();

    const el: HTMLElement = fixture.nativeElement;
    const del: HTMLButtonElement = actionButton(el, 'Șterge', 'Familie');
    expect(del.disabled).toBe(true);
    expect(del.textContent).not.toContain('Șterge');
    expect(el.querySelector('.wt-nom__hint')?.textContent).toContain(
      'se poate redenumi, nu se poate șterge',
    );
  });

  it('folosirea > 0 deschide dialogul de reasignare, cu celelalte valori ca destinații', () => {
    const fixture: ComponentFixture<SettingsNomenclatures> =
      TestBed.createComponent(SettingsNomenclatures);
    fixture.detectChanges();

    const del: HTMLButtonElement = actionButton(
      fixture.nativeElement,
      'Șterge',
      'Coleg',
    );
    expect(del.disabled).toBe(false);
    del.click();

    expect(dialogs.open).toHaveBeenCalledTimes(1);
    const [component, config] = dialogs.open.mock.calls[0] as [
      unknown,
      { data: { row: Nomenclature; others: readonly Nomenclature[] } },
    ];
    expect(component).toBe(NomenclatureDeleteDialog);
    expect(config.data.row.id).toBe(3);
    expect(config.data.others.map((other) => other.id)).toEqual([1, 2]);
  });

  it('folosirea 0 trece prin confirmare și apelează store.remove', async () => {
    const fixture: ComponentFixture<SettingsNomenclatures> =
      TestBed.createComponent(SettingsNomenclatures);
    fixture.detectChanges();

    const del: HTMLButtonElement = actionButton(fixture.nativeElement, 'Șterge', 'Prieten');
    del.click();
    await Promise.resolve();
    await Promise.resolve();

    expect(confirmSrv.confirm).toHaveBeenCalledTimes(1);
    expect(store.remove).toHaveBeenCalledWith(2);
    expect(dialogs.open).not.toHaveBeenCalled();
  });

  it('Ctrl+N deschide foaia de creare, dar nu fără Ctrl sau pe un câmp focusat', () => {
    const fixture: ComponentFixture<SettingsNomenclatures> =
      TestBed.createComponent(SettingsNomenclatures);
    fixture.detectChanges();

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'n' }));
    expect(dialogs.open).not.toHaveBeenCalled();

    const input: HTMLInputElement = document.createElement('input');
    document.body.appendChild(input);
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'n', ctrlKey: true, bubbles: true }));
    expect(dialogs.open).not.toHaveBeenCalled();
    input.remove();

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'n', ctrlKey: true }));
    expect(dialogs.open).toHaveBeenCalledTimes(1);
    const [component, config] = dialogs.open.mock.calls[0] as [
      unknown,
      { heading: string; data: { kind: string; value: Nomenclature | null } },
    ];
    expect(component).toBe(NomenclatureDialog);
    expect(config.data.kind).toBe('invitation_status');
    expect(config.data.value).toBeNull();
  });

  it('tipul fără valori arată starea goală cu butonul de adăugare', () => {
    const fixture: ComponentFixture<SettingsNomenclatures> =
      TestBed.createComponent(SettingsNomenclatures);
    fixture.detectChanges();

    const kindButton: HTMLElement | null =
      (Array.from(
        (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('.wt-nom__kind'),
      ).find((btn) => (btn.textContent ?? '').includes('Părți')) as HTMLElement | null) ?? null;
    expect(kindButton).not.toBeNull();
    kindButton?.click();
    fixture.detectChanges();

    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('.wt-nom__empty')?.textContent).toContain('Nicio valoare');
    const cta: HTMLButtonElement | null = el.querySelector('.wt-nom__empty .wt-button');
    expect(cta?.textContent).toContain('Adaugă');
  });

  it('rădăcina paginii are clasa de animație la intrare', () => {
    const fixture: ComponentFixture<SettingsNomenclatures> =
      TestBed.createComponent(SettingsNomenclatures);
    fixture.detectChanges();

    const root: HTMLElement | null = fixture.nativeElement.querySelector('section');
    expect(root?.classList.contains('wt-settings-enter')).toBe(true);
  });

  it('nu mai afișează butoanele de mutare și păstrează mânerul de glisare', () => {
    const fixture: ComponentFixture<SettingsNomenclatures> =
      TestBed.createComponent(SettingsNomenclatures);
    fixture.detectChanges();

    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('[aria-label="Mută mai sus"]')).toBeNull();
    expect(el.querySelector('[aria-label="Mută mai jos"]')).toBeNull();
    expect(el.querySelectorAll('.wt-nom__drag').length).toBe(3);

    const firstRow: HTMLElement = el.querySelector('tbody tr') as HTMLElement;
    const handle: HTMLElement = firstRow.querySelector('.wt-nom__drag') as HTMLElement;
    const edit: HTMLElement = firstRow.querySelector(
      '.wt-nom__actions .wt-iconbtn',
    ) as HTMLElement;
    expect(handle.compareDocumentPosition(edit) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('mută rândul cu Alt+Săgeată și salvează ordinea nouă', () => {
    const fixture: ComponentFixture<SettingsNomenclatures> =
      TestBed.createComponent(SettingsNomenclatures);
    fixture.detectChanges();

    const row: HTMLElement = fixture.nativeElement.querySelector(
      'tbody tr[data-item-id="1"]',
    );
    row.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true, bubbles: true }),
    );

    expect(store.reorderOptimistic).toHaveBeenCalledWith('invitation_status', [2, 1, 3]);
  });

  it('la glisare salvează ordinea nouă a valorilor', () => {
    const fixture: ComponentFixture<SettingsNomenclatures> =
      TestBed.createComponent(SettingsNomenclatures);
    fixture.detectChanges();

    const list: CdkDropList = fixture.debugElement
      .query(By.directive(DragReorder))
      .injector.get(CdkDropList);
    list.dropped.emit({ previousIndex: 0, currentIndex: 2 } as unknown as CdkDragDrop<number>);

    expect(store.reorderOptimistic).toHaveBeenCalledWith('invitation_status', [2, 3, 1]);
  });
});

describe('SettingsNomenclatures - paginare și reordonare pe pagini', () => {
  /** 12 valori pe tipul activ, pentru paginare. */
  const MANY: Nomenclature[] = Array.from({ length: 12 }, (_, index: number) => ({
    id: index + 1,
    kind: 'invitation_status',
    code: `s${index + 1}`,
    label: `Valoare ${String(index + 1).padStart(2, '0')}`,
    color: null,
    sortOrder: index,
    isSystem: false,
    deletedAt: null,
    usageCount: 0,
  }));

  /** Forma instanței, cu semnalul de pagină expus pentru test. */
  interface NomenclaturesPaged {
    readonly pageFirst: { (): number; set(value: number): void };
    onPage(event: { first: number; rows: number }): void;
    selectKind(kind: string): void;
  }

  type FixtureComponent = {
    fixture: ComponentFixture<SettingsNomenclatures>;
    component: NomenclaturesPaged;
  };

  /** Montează pagina cu 12 valori, opțional deja pe pagina 2. */
  async function setupPaged(first: number): Promise<FixtureComponent> {
    const store: NomenclatureStore = mockStore({ invitation_status: [...MANY], side: [] });
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        providePrimeNG({ theme: { preset: WEDDING_PRESET, options: THEME_OPTIONS } }),
        MessageService,
        { provide: NomenclatureStore, useValue: store },
        { provide: DialogService, useValue: { open: vi.fn().mockResolvedValue(null) } },
        { provide: ConfirmService, useValue: { confirm: vi.fn().mockResolvedValue(true) } },
      ],
    });
    const fixture: ComponentFixture<SettingsNomenclatures> =
      TestBed.createComponent(SettingsNomenclatures);
    (fixture.componentInstance as unknown as NomenclaturesPaged).pageFirst.set(first);
    fixture.detectChanges();
    return { fixture, component: fixture.componentInstance as unknown as NomenclaturesPaged };
  }

  /** Etichetele vizibile, în ordinea DOM. */
  function visibleLabels(el: HTMLElement): string[] {
    return Array.from(
      el.querySelectorAll('.wt-nom__value') as NodeListOf<HTMLElement>,
    ).map((node) => node.textContent?.trim() ?? '');
  }

  /** Ordinea completă așteptată: primele 10 id-uri plus felia paginii 2. */
  const FULL_PAGE2: number[] = [
    ...Array.from({ length: 10 }, (_, index: number) => index + 1),
    12,
    11,
  ];

  it('pagina 2 arată restul valorilor, cu paginatorul vizibil', async () => {
    const { fixture } = await setupPaged(10);
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelectorAll('tbody tr').length).toBe(2);
    expect(visibleLabels(el)).toEqual(['Valoare 11', 'Valoare 12']);
    expect(el.querySelector('.wt-nom__footer p-paginator')).toBeTruthy();
    expect(el.querySelector('.wt-nom__footer .wt-nom__range')).toBeTruthy();
  });

  it('reordonarea prin glisare pe pagina 2 trimite ordinea completă a tipului', async () => {
    const { fixture } = await setupPaged(10);

    const list: CdkDropList = fixture.debugElement
      .query(By.directive(DragReorder))
      .injector.get(CdkDropList);
    list.dropped.emit({ previousIndex: 1, currentIndex: 0 } as unknown as CdkDragDrop<number>);

    const store = TestBed.inject(NomenclatureStore);
    expect(store.reorderOptimistic).toHaveBeenCalledWith('invitation_status', FULL_PAGE2);
  });

  it('Alt+Săgeată pe pagina 2 trimite și el ordinea completă a tipului', async () => {
    const { fixture } = await setupPaged(10);

    const row: HTMLElement = fixture.nativeElement.querySelector(
      'tbody tr[data-item-id="12"]',
    ) as HTMLElement;
    row.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowUp', altKey: true, bubbles: true }),
    );

    const store = TestBed.inject(NomenclatureStore);
    expect(store.reorderOptimistic).toHaveBeenCalledWith('invitation_status', FULL_PAGE2);
  });

  it('schimbarea tipului revine la prima pagină', async () => {
    const { fixture, component } = await setupPaged(10);
    expect(component.pageFirst()).toBe(10);

    component.selectKind('side');
    fixture.detectChanges();
    expect(component.pageFirst()).toBe(0);
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('.wt-nom__empty')).not.toBeNull();
  });
});

describe('NomenclatureDeleteDialog', () => {
  /** Datele injectate în foaie, și prin `data` și prin `dialogConfig.data`. */
  const DELETE_DATA = {
    row: ROWS['invitation_status'][2],
    others: [ROWS['invitation_status'][0], ROWS['invitation_status'][1]],
  };

  /** Montază foaia cu config injectat manual și store mock. */
  function create(): ComponentFixture<NomenclatureDeleteDialog> {
    const store: NomenclatureStore = mockStore();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        providePrimeNG({ theme: { preset: WEDDING_PRESET, options: THEME_OPTIONS } }),
        MessageService,
        { provide: NomenclatureStore, useValue: store },
        {
          provide: DynamicDialogConfig,
          useValue: {
            data: DELETE_DATA,
            dialogRef: {
              close: vi.fn().mockResolvedValue(true),
              cancel: vi.fn().mockResolvedValue(true),
            },
            dialogConfig: { heading: 'Șterge valoarea', data: DELETE_DATA },
          },
        },
      ],
    });
    return TestBed.createComponent(NomenclatureDeleteDialog);
  }

  it('afișează utilizarea, dezactivează mutarea până la alegerea țintei, apoi reasignează', () => {
    const fixture: ComponentFixture<NomenclatureDeleteDialog> = create();
    fixture.detectChanges();

    const el: HTMLElement = fixture.nativeElement;
    expect(el.textContent).toContain('Folosită de 5 înregistrări');
    expect(el.querySelector('p-select')).not.toBeNull();

    const del: HTMLButtonElement = el.querySelector('.wt-nomdel__actions .wt-button--danger') as HTMLButtonElement;
    expect(del.disabled).toBe(true);

    const component = fixture.componentInstance as unknown as {
      target: { set(value: number): void };
    };
    component.target.set(1);
    fixture.detectChanges();
    expect(del.disabled).toBe(false);
    del.click();
    fixture.detectChanges();
    expect(del.textContent).toContain('Mută și șterge');
  });
});
