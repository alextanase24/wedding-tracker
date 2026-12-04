import { Component, inject } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { providePrimeNG } from 'primeng/config';

import { ConfirmService } from '../../../core/services/confirm.service';
import { WEDDING_PRESET, THEME_OPTIONS } from '../../../core/theme/theme.config';
import { ConfirmDialog } from './confirm-dialog';

@Component({ imports: [ConfirmDialog], template: `<app-confirm-dialog />` })
class TestHost {}

describe('ConfirmDialog', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        providePrimeNG({ theme: { preset: WEDDING_PRESET, options: THEME_OPTIONS } }),
      ],
    });
  });

  function render(): { fixture: ComponentFixture<TestHost>; confirm: ConfirmService } {
    const fixture: ComponentFixture<TestHost> = TestBed.createComponent(TestHost);
    fixture.detectChanges();
    return { fixture, confirm: TestBed.inject(ConfirmService) };
  }

  function actionButtons(): HTMLElement[] {
    return [...document.querySelectorAll('.wt-sheet__actions .wt-button')] as HTMLElement[];
  }

  it('în modul normal butonul de confirmare expune iconița check și emite `true`', async () => {
    const { fixture, confirm } = render();
    const decided: Promise<boolean> = confirm.confirm({ message: 'Continui?' });
    fixture.detectChanges();

    const ok = actionButtons().find((b: HTMLElement) => !b.classList.contains('wt-button--text'));
    expect(ok?.querySelector('i.pi-check[aria-hidden="true"]')).not.toBeNull();
    expect(ok?.querySelector('i.pi-trash')).toBeNull();

    ok?.click();
    expect(await decided).toBe(true);
  });

  it('în modul periculos butonul de confirmare expune iconița trash, cu stilul danger', () => {
    const { fixture, confirm } = render();
    void confirm.confirm({ message: 'Ștergi?', danger: true });
    fixture.detectChanges();

    const ok = actionButtons().find((b: HTMLElement) => b.classList.contains('wt-button--danger'));
    expect(ok?.querySelector('i.pi-trash[aria-hidden="true"]')).not.toBeNull();
    expect(ok?.querySelector('i.pi-check')).toBeNull();
  });

  it('butonul de anulare expune iconița times și emite `false`', async () => {
    const { fixture, confirm } = render();
    const decided: Promise<boolean> = confirm.confirm({ message: 'Continui?' });
    fixture.detectChanges();

    const cancel = actionButtons().find((b: HTMLElement) => b.classList.contains('wt-button--text'));
    expect(cancel?.querySelector('i.pi-times[aria-hidden="true"]')).not.toBeNull();

    cancel?.click();
    expect(await decided).toBe(false);
  });
});
