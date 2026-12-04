import { TestBed } from '@angular/core/testing';

import { UnsavedChangesService } from './unsaved-changes.service';

describe('UnsavedChangesService', () => {
  let service: UnsavedChangesService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(UnsavedChangesService);
  });

  it('confirmDiscard re-întoarce promisiunea în curs și nu suprascrie resolver-ul', async () => {
    service.markDirty();

    const p1: Promise<boolean> = service.confirmDiscard();
    const p2: Promise<boolean> = service.confirmDiscard();

    expect(p2).toBe(p1);
    expect(service.confirmationVisible()).toBe(true);

    service.resolveDiscard(true);

    await expect(p1).resolves.toBe(true);
    await expect(p2).resolves.toBe(true);
    expect(service.confirmationVisible()).toBe(false);
  });

  it('refuzul rezolvă ambele promisiuni cu false și păstrează dirty', async () => {
    service.markDirty();

    const p1: Promise<boolean> = service.confirmDiscard();
    const p2: Promise<boolean> = service.confirmDiscard();

    service.resolveDiscard(false);

    await expect(p1).resolves.toBe(false);
    await expect(p2).resolves.toBe(false);
    expect(service.isDirty()).toBe(true);
  });

  it('după rezolvare, un nou confirmDiscard e independent', async () => {
    service.markDirty();

    const p1: Promise<boolean> = service.confirmDiscard();
    service.resolveDiscard(true);
    await expect(p1).resolves.toBe(true);

    service.markDirty();
    const p3: Promise<boolean> = service.confirmDiscard();
    expect(p3).not.toBe(p1);

    service.resolveDiscard(true);
    await expect(p3).resolves.toBe(true);
  });
});
