import { definePreset } from '@primeuix/styled';
import Aura from '@primeuix/themes/aura';
import type { ColorScale } from '@primeuix/styled';

export type ThemeMode = 'light' | 'dark' | 'system';

export type PrimaryKey = 'blue' | 'purple' | 'pink' | 'red' | 'orange' | 'green' | 'teal';

export type AccentValue = PrimaryKey | `#${string}`;

export type RadiusKey = 'sq' | 'sm' | 'md' | 'lg';

export type PrimaryPalette = Omit<Required<ColorScale>, 0>;

export interface PrimaryOption {
  readonly key: PrimaryKey;
  readonly swatch: string;
}

/** Etichetele vin din dicționar la randare; aici rămân doar datele fixe. */
export const PRIMARY_OPTIONS: readonly PrimaryOption[] = [
  { key: 'blue', swatch: '#007aff' },
  { key: 'purple', swatch: '#af52de' },
  { key: 'pink', swatch: '#ff2d55' },
  { key: 'red', swatch: '#ef4444' },
  { key: 'orange', swatch: '#ff9500' },
  { key: 'green', swatch: '#34c759' },
  { key: 'teal', swatch: '#14b8a6' },
];

export const PRIMARY_PALETTES: Record<PrimaryKey, PrimaryPalette> = {
  blue: {
    50: '#eef6ff', 100: '#d9ebff', 200: '#b3d7ff', 300: '#7fbcff', 400: '#4aa3ff',
    500: '#007aff', 600: '#0068db', 700: '#0057b8', 800: '#004693', 900: '#00376f', 950: '#00234a',
  },
  purple: {
    50: '#f8f0fe', 100: '#f0dcfd', 200: '#e2bcfb', 300: '#d094f6', 400: '#c274ef',
    500: '#af52de', 600: '#9a3bc8', 700: '#812fa6', 800: '#6a2887', 900: '#57246e', 950: '#360f46',
  },
  pink: {
    50: '#fff0f4', 100: '#ffdce6', 200: '#ffb8cd', 300: '#ff8bab', 400: '#ff5f88',
    500: '#ff2d55', 600: '#e60044', 700: '#c0003a', 800: '#9d0032', 900: '#7f002b', 950: '#4d0019',
  },
  red: {
    50: '#fef2f2', 100: '#fee2e2', 200: '#fecaca', 300: '#fca5a5', 400: '#f87171',
    500: '#ef4444', 600: '#dc2626', 700: '#b91c1c', 800: '#991b1b', 900: '#7f1d1d', 950: '#450a0a',
  },
  orange: {
    50: '#fff6e8', 100: '#ffecd0', 200: '#ffd6a0', 300: '#ffbb66', 400: '#ffa333',
    500: '#ff9500', 600: '#db8000', 700: '#b56a00', 800: '#925400', 900: '#764200', 950: '#422500',
  },
  green: {
    50: '#eefdf2', 100: '#d6f8e0', 200: '#adefc2', 300: '#74e29c', 400: '#3ccf72',
    500: '#34c759', 600: '#28a745', 700: '#218a3a', 800: '#1d6d31', 900: '#18592a', 950: '#0a3216',
  },
  teal: {
    50: '#f0fdfa', 100: '#ccfbf1', 200: '#99f6e4', 300: '#5eead4', 400: '#2dd4bf',
    500: '#14b8a6', 600: '#0d9488', 700: '#0f766e', 800: '#115e59', 900: '#134e4a', 950: '#042f2e',
  },
};

export function isPrimary(value: AccentValue): value is PrimaryKey {
  return PRIMARY_OPTIONS.some((option) => option.key === value);
}

function hexToHsl(hex: string): { h: number; s: number; l: number } {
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
  h = (h * 60 + 360) % 360;
  return { h, s, l };
}

function hslToHex(h: number, s: number, l: number): `#${string}` {
  const c: number = (1 - Math.abs(2 * l - 1)) * s;
  const x: number = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m: number = l - c / 2;
  let rgb: [number, number, number];
  if (h < 60) {
    rgb = [c, x, 0];
  } else if (h < 120) {
    rgb = [x, c, 0];
  } else if (h < 180) {
    rgb = [0, c, x];
  } else if (h < 240) {
    rgb = [0, x, c];
  } else if (h < 300) {
    rgb = [x, 0, c];
  } else {
    rgb = [c, 0, x];
  }
  const toHex = (v: number): string =>
    Math.round((v + m) * 255)
      .toString(16)
      .padStart(2, '0');
  return `#${toHex(rgb[0])}${toHex(rgb[1])}${toHex(rgb[2])}`;
}

const SCALE_LIGHTNESS: readonly (readonly [number, number])[] = [
  [50, 0.97], [100, 0.94], [200, 0.87], [300, 0.78], [400, 0.67],
  [500, 0.55], [600, 0.48], [700, 0.4], [800, 0.32], [900, 0.24], [950, 0.15],
];

export function paletteFromHex(hex: string): PrimaryPalette {
  const { h, s, l } = hexToHsl(hex);
  const palette: Record<number, string> = {};
  for (const [key, level] of SCALE_LIGHTNESS) {
    palette[key] = hslToHex(h, s, key === 500 ? l : level);
  }
  return palette as PrimaryPalette;
}

export function resolveAccent(value: AccentValue): PrimaryPalette {
  return isPrimary(value) ? PRIMARY_PALETTES[value] : paletteFromHex(value);
}

/** Deschide o culoare păstrând nuanța și saturația, pentru stările de hover/active pe temă întunecată. */
function lighten(hex: string, amount: number): string {
  const { h, s, l } = hexToHsl(hex);
  return hslToHex(h, s, Math.min(l + amount, 1));
}

/** Alege negru sau alb pentru textul de pe accent, după luminanța relativă (WCAG). */
export function contrastOn(hex: string): string {
  const channel = (v: number): number => {
    const c: number = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const luminance: number =
    0.2126 * channel(parseInt(hex.slice(1, 3), 16)) +
    0.7152 * channel(parseInt(hex.slice(3, 5), 16)) +
    0.0722 * channel(parseInt(hex.slice(5, 7), 16));
  return luminance > 0.179 ? '#111111' : '#ffffff';
}

/** Rotește nuanța cu 180° păstrând saturația și luminozitatea culorii de bază. */
export function complementHex(hex: string): `#${string}` {
  const { h, s, l } = hexToHsl(hex);
  return hslToHex((h + 180) % 360, s, l);
}

export interface SecondaryOption {
  readonly key: PrimaryKey;
  readonly hex: `#${string}`;
  readonly labelKey: string;
}

/** Accentele secundare sunt complementare pasului 500 al fiecărui accent primar. */
export const SECONDARY_OPTIONS: readonly SecondaryOption[] = PRIMARY_OPTIONS.map((option) => ({
  key: option.key,
  hex: complementHex(PRIMARY_PALETTES[option.key][500]),
  labelKey: `theme.secondaryOf.${option.key}`,
}));

export const DEFAULT_SECONDARY: `#${string}` =
  SECONDARY_OPTIONS.find((option) => option.key === 'blue')?.hex ?? '#ff8000';

export interface RadiusOption {
  readonly key: RadiusKey;
  readonly px: number;
}

export const RADIUS_OPTIONS: readonly RadiusOption[] = [
  { key: 'sq', px: 0 },
  { key: 'sm', px: 10 },
  { key: 'md', px: 14 },
  { key: 'lg', px: 18 },
];

export function radiusPx(radius: RadiusKey): number {
  return RADIUS_OPTIONS.find((option) => option.key === radius)?.px ?? 14;
}

export function buildPreset(
  primary: AccentValue,
  secondary: AccentValue,
  radius: RadiusKey,
): ReturnType<typeof definePreset> {
  const base: number = RADIUS_OPTIONS.find((option) => option.key === radius)?.px ?? 14;
  const primaryPalette: PrimaryPalette = resolveAccent(primary);
  const secondaryPalette: PrimaryPalette = resolveAccent(secondary);
  const primaryBase: string = primaryPalette[500];
  const secondaryBase: string = secondaryPalette[500];
  const primaryContrast: string = contrastOn(primaryBase);
  const secondaryContrast: string = contrastOn(secondaryBase);

  const radii: Record<string, string> =
    base === 0
      ? { sm: '0px', md: '0px', lg: '0px', xl: '0px' }
      : {
          sm: `${Math.max(base - 4, 6)}px`,
          md: `${base}px`,
          lg: `${base + 2}px`,
          xl: `${base + 4}px`,
        };

  return definePreset(Aura, {
    primitive: {
      borderRadius: radii,
    },
    // Bifa rămâne pătrată, iar corpul foii primește padare sus pentru eticheta flotantă.
    components: {
      checkbox: {
        root: { borderRadius: base === 0 ? '0px' : '2px' },
      },
      dialog: {
        content: { padding: '1.75rem 1.25rem 1.25rem' },
      },
    },
    semantic: {
      primary: { ...primaryPalette, contrastColor: primaryContrast } as unknown as PrimaryPalette,
      ...({
        secondary: {
          ...secondaryPalette,
          color: secondaryBase,
          contrastColor: secondaryContrast,
        },
      } as Record<string, unknown>),
      // În modul întunecat Aura folosește pasul 400; folosim culoarea aleasă și stări mai deschise.
      ...({
        colorScheme: {
          light: {
            primary: { contrastColor: primaryContrast },
            secondary: { color: secondaryBase, contrastColor: secondaryContrast },
          },
          dark: {
            primary: {
              color: primaryBase,
              contrastColor: primaryContrast,
              hoverColor: lighten(primaryBase, 0.08),
              activeColor: lighten(primaryBase, 0.16),
            },
            secondary: {
              color: secondaryBase,
              contrastColor: secondaryContrast,
              hoverColor: lighten(secondaryBase, 0.08),
              activeColor: lighten(secondaryBase, 0.16),
            },
          },
        },
      } as Record<string, unknown>),
      focusRing: {
        width: '2px',
        style: 'solid',
        color: '{primary.color}',
        offset: '2px',
        shadow: 'none',
      },
      formField: {
        borderRadius: '{border.radius.md}',
      },
      content: {
        borderRadius: '{border.radius.lg}',
      },
      navigation: {
        item: {
          borderRadius: '{border.radius.md}',
        },
      },
      overlay: {
        select: {
          borderRadius: '{border.radius.md}',
          shadow: '0 8px 24px -12px rgba(15, 23, 42, 0.24)',
        },
        popover: {
          borderRadius: '{border.radius.lg}',
          shadow: '0 12px 32px -16px rgba(15, 23, 42, 0.28)',
        },
        modal: {
          borderRadius: '{border.radius.xl}',
          padding: '1.25rem',
          shadow: '0 24px 64px -24px rgba(15, 23, 42, 0.35)',
        },
      },
    },
  });
}

export const WEDDING_PRESET = buildPreset('blue', 'teal', 'md');

export const THEME_OPTIONS = {
  darkModeSelector: '.wt-dark',
  cssLayer: {
    name: 'primeng',
    order: 'theme, base, primeng, components, utilities',
  },
} as const;