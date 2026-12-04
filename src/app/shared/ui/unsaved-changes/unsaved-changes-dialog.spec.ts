import { Component, inject } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { providePrimeNG } from 'primeng/config';

import { UnsavedChangesService } from '../../../core/services/unsaved-changes.service';
import { WEDDING_PRESET, THEME_OPTIONS } from '../../../core/theme/theme.config';
import { UnsavedChangesDialog } from './unsaved-changes-dialog';

@Component({ imports: [UnsavedChangesDialog], template: `<app-unsaved-changes-dialog />` })
class TestHost {}

describe('UnsavedChangesDialog', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        providePrimeNG({ theme: { preset: WEDDING_PRESET, options: THEME_OPTIONS } }),
      ],
    });
  });

  async function renderOpen(): Promise<ComponentFixture<TestHost>> {
    const fixture: ComponentFixture<TestHost> = TestBed.createComponent(TestHost);
    fixture.detectChanges();
    const service: UnsavedChangesService = TestBed.inject(UnsavedChangesService);
    service.markDirty();
    service.confirmDiscard().then((discard: boolean): void => {
      if (discard) {
        service.markClean();
      }
    });
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture;
  }

  function actionButtons(): HTMLElement[] {
    return [...document.querySelectorAll('.wt-sheet__actions .wt-button')] as HTMLElement[];
  }

  it('butonul Continuă editarea expune iconița pencil și păstrează formularul', async () => {
    const fixture = await renderOpen();

    const keep = actionButtons().find((b: HTMLElement) => b.classList.contains('wt-button--text'));
    expect(keep?.querySelector('i.pi-pencil[aria-hidden="true"]')).not.toBeNull();

    keep?.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(TestBed.inject(UnsavedChangesService).isDirty()).toBe(true);
  });

  it('butonul Renunță expune iconița trash și curăță starea', async () => {
    const fixture = await renderOpen();

    const discard = actionButtons().find((b: HTMLElement) => b.classList.contains('wt-button--danger'));
    expect(discard?.querySelector('i.pi-trash[aria-hidden="true"]')).not.toBeNull();

    discard?.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(TestBed.inject(UnsavedChangesService).isDirty()).toBe(false);
  });
});
