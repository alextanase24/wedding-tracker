import {
  collectPlanGuides,
  PlanGuides,
  PlanGuideTable,
  snapPlanPosition,
} from './plan-guides.util';

const GUIDES: PlanGuides = { xs: [10, 50, 80], ys: [20, 50, 70] };

describe('collectPlanGuides', () => {
  it('adună axele celorlalte mese plus centrul, sortat și fără duplicate', () => {
    const tables: PlanGuideTable[] = [
      { id: 1, posX: 30, posY: 20 },
      { id: 2, posX: 50, posY: 80 },
      { id: 3, posX: 30, posY: 50 },
    ];
    expect(collectPlanGuides(tables, 1)).toEqual({ xs: [30, 50], ys: [50, 80] });
  });

  it('ignoră masa activă', () => {
    const tables: PlanGuideTable[] = [
      { id: 1, posX: 10, posY: 10 },
      { id: 2, posX: 60, posY: 30 },
    ];
    expect(collectPlanGuides(tables, 2)).toEqual({ xs: [10, 50], ys: [10, 50] });
  });

  it('fără mese rămâne doar centrul', () => {
    expect(collectPlanGuides([], 1)).toEqual({ xs: [50], ys: [50] });
  });
});

describe('snapPlanPosition', () => {
  it('nu lipește în afara pragului', () => {
    expect(snapPlanPosition(40, 40, GUIDES)).toEqual({ x: 40, y: 40, guideX: null, guideY: null });
  });

  it('lipește doar pe X', () => {
    expect(snapPlanPosition(49, 40, GUIDES)).toEqual({ x: 50, y: 40, guideX: 50, guideY: null });
  });

  it('lipește doar pe Y', () => {
    expect(snapPlanPosition(40, 70.8, GUIDES)).toEqual({ x: 40, y: 70, guideX: null, guideY: 70 });
  });

  it('lipește pe ambele axe', () => {
    expect(snapPlanPosition(79.2, 20.4, GUIDES)).toEqual({ x: 80, y: 20, guideX: 80, guideY: 20 });
  });

  it('alege cel mai apropiat dintre două ghidaje', () => {
    expect(snapPlanPosition(49.2, 40, GUIDES).x).toBe(50);
    expect(snapPlanPosition(80.9, 40, GUIDES).guideX).toBe(80);
  });

  it('la distanță egală alege valoarea mai mică, determinist', () => {
    const symmetric: PlanGuides = { xs: [40, 41], ys: [] };
    expect(snapPlanPosition(40.5, 0, symmetric).guideX).toBe(40);
    expect(snapPlanPosition(40.5, 0, symmetric).guideX).toBe(40);
  });

  it('lipește de ghidajul central', () => {
    expect(snapPlanPosition(50.5, 50.5, GUIDES)).toEqual({
      x: 50,
      y: 50,
      guideX: 50,
      guideY: 50,
    });
  });

  it('limitează la 2..98 după lipire', () => {
    const edges: PlanGuides = { xs: [0, 100], ys: [0, 100] };
    expect(snapPlanPosition(0.5, 99.5, edges)).toEqual({
      x: 2,
      y: 98,
      guideX: 0,
      guideY: 100,
    });
  });

  it('fără ghidaje păstrează poziția brută', () => {
    const empty: PlanGuides = { xs: [], ys: [] };
    expect(snapPlanPosition(35.4, 61.2, empty)).toEqual({
      x: 35.4,
      y: 61.2,
      guideX: null,
      guideY: null,
    });
  });

  it('respectă pragul dat', () => {
    expect(snapPlanPosition(45, 40, GUIDES, 5).guideX).toBe(50);
    expect(snapPlanPosition(45, 40, GUIDES, 4.9).guideX).toBeNull();
  });
});
