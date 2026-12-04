import {
  buildPreset,
  complementHex,
  contrastOn,
  DEFAULT_SECONDARY,
  paletteFromHex,
  PRIMARY_OPTIONS,
  PRIMARY_PALETTES,
  SECONDARY_OPTIONS,
} from './theme.config';

type PresetComponents = {
  checkbox?: { root?: { borderRadius?: string } };
  dialog?: { content?: { padding?: string } };
};

/** Stările unui accent în cele două scheme, așa cum ajung ele în preset. */
type PresetScheme = {
  primary?: { color?: string; contrastColor?: string; hoverColor?: string };
  secondary?: { color?: string; contrastColor?: string };
};

type PresetSemantic = PresetScheme & {
  colorScheme?: { light?: PresetScheme; dark?: PresetScheme };
};

function components(preset: ReturnType<typeof buildPreset>): PresetComponents {
  return preset['components'] as PresetComponents;
}

function semantic(preset: ReturnType<typeof buildPreset>): PresetSemantic {
  return preset['semantic'] as PresetSemantic;
}

/** Luminozitatea HSL a unei culori hex, folosită la comparațiile de accent. */
function lightness(hex: string): number {
  const r: number = parseInt(hex.slice(1, 3), 16) / 255;
  const g: number = parseInt(hex.slice(3, 5), 16) / 255;
  const b: number = parseInt(hex.slice(5, 7), 16) / 255;
  return (Math.max(r, g, b) + Math.min(r, g, b)) / 2;
}

/** Nuanța, saturația și luminozitatea unei culori hex, pentru verificarea rotației de accent. */
function hsl(hex: string): { h: number; s: number; l: number } {
  const r: number = parseInt(hex.slice(1, 3), 16) / 255;
  const g: number = parseInt(hex.slice(3, 5), 16) / 255;
  const b: number = parseInt(hex.slice(5, 7), 16) / 255;
  const max: number = Math.max(r, g, b);
  const min: number = Math.min(r, g, b);
  const l: number = (max + min) / 2;
  const d: number = max - min;
  if (d === 0) {
    return { h: 0, s: 0, l };
  }
  const s: number = d / (1 - Math.abs(2 * l - 1));
  let h: number;
  if (max === r) {
    h = ((g - b) / d) % 6;
  } else if (max === g) {
    h = (b - r) / d + 2;
  } else {
    h = (r - g) / d + 4;
  }
  return { h: (h * 60 + 360) % 360, s, l };
}

/** Distanța unghiulară a diferenței de nuanță față de 180°. */
function rotationDelta(from: number, to: number): number {
  const diff: number = (((to - from) % 360) + 360) % 360;
  const delta: number = Math.abs(diff - 180);
  return Math.min(delta, 360 - delta);
}

describe('Theme preset', () => {
  it('bifa rămâne pătrată indiferent de rotunjirea temei', () => {
    expect(components(buildPreset('blue', 'teal', 'md')).checkbox?.root?.borderRadius).toBe('2px');
    expect(components(buildPreset('blue', 'teal', 'lg')).checkbox?.root?.borderRadius).toBe('2px');
    expect(components(buildPreset('blue', 'teal', 'sm')).checkbox?.root?.borderRadius).toBe('2px');
  });

  it('tema „Pătrat” lasă și bifa fără rotunjire', () => {
    const preset = components(buildPreset('blue', 'teal', 'sq'));
    expect(preset.checkbox?.root?.borderRadius).toBe('0px');
  });

  it('corpul foii are padare de sus mărită pentru eticheta flotantă over', () => {
    const preset = components(buildPreset('blue', 'teal', 'md'));
    expect(preset.dialog?.content?.padding).toBe('1.75rem 1.25rem 1.25rem');
  });
});

describe('Accente secundare complementare', () => {
  it('are șapte presetări, în ordinea accentelor primare', () => {
    expect(SECONDARY_OPTIONS).toHaveLength(7);
    expect(SECONDARY_OPTIONS.map((option) => option.key)).toEqual(
      PRIMARY_OPTIONS.map((option) => option.key),
    );
    expect(SECONDARY_OPTIONS.map((option) => option.labelKey)).toEqual(
      PRIMARY_OPTIONS.map((option) => `theme.secondaryOf.${option.key}`),
    );
  });

  it('rotește nuanța cu 180° păstrând saturația și luminozitatea pasului 500', () => {
    for (const option of SECONDARY_OPTIONS) {
      expect(option.hex).toMatch(/^#[0-9a-f]{6}$/);
      const primary = hsl(PRIMARY_PALETTES[option.key][500]);
      const secondary = hsl(option.hex);
      expect(rotationDelta(primary.h, secondary.h)).toBeLessThanOrEqual(2);
      expect(secondary.s).toBeCloseTo(primary.s, 2);
      expect(secondary.l).toBeCloseTo(primary.l, 2);
    }
  });

  it('presetarea implicită este complementul albastrei', () => {
    expect(DEFAULT_SECONDARY).toBe(complementHex(PRIMARY_PALETTES.blue[500]));
    expect(DEFAULT_SECONDARY).toBe(SECONDARY_OPTIONS[0].hex);
  });

  it('complementHex rotește nuanța oricărei culori cu 180°', () => {
    const source = hsl('#2563eb');
    const result = hsl(complementHex('#2563eb'));
    expect(rotationDelta(source.h, result.h)).toBeLessThanOrEqual(2);
    expect(result.s).toBeCloseTo(source.s, 2);
    expect(result.l).toBeCloseTo(source.l, 2);
  });
});

describe('Accent personalizat în tema întunecată', () => {
  it('paletteFromHex păstrează luminozitatea aleasă la pasul 500', () => {
    const palette = paletteFromHex('#101820');
    expect(palette[500]).toBe('#101820');
    expect(lightness(palette[500])).toBeCloseTo(0.094, 2);
  });

  it('previzualizarea unui accent închis îl păstrează închis pe tema întunecată', () => {
    const scheme = semantic(buildPreset('#101820', 'teal', 'md')).colorScheme;
    expect(scheme?.dark?.primary?.color).toBe('#101820');
    expect(lightness(scheme?.dark?.primary?.color ?? '#ffffff')).toBeCloseTo(0.094, 2);
    expect(lightness(scheme?.dark?.primary?.hoverColor ?? '#000000')).toBeGreaterThan(0.094);
  });

  it('contrastColor se inversează după luminanța accentului', () => {
    expect(contrastOn('#101820')).toBe('#ffffff');
    expect(contrastOn('#ffd400')).toBe('#111111');
    const darkAccent = semantic(buildPreset('#101820', '#ffd400', 'md'));
    expect(darkAccent.colorScheme?.dark?.primary?.contrastColor).toBe('#ffffff');
    expect(darkAccent.colorScheme?.dark?.secondary?.contrastColor).toBe('#111111');
    expect(darkAccent.colorScheme?.light?.primary?.contrastColor).toBe('#ffffff');
  });
});
