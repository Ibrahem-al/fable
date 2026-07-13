/**
 * Accent color math — OWNER: W5e settings-theming.
 *
 * Pure and DOM-free so it unit-tests in the node vitest env. `hexToHsl` mirrors
 * the conversion in core/settings/settings-store.ts EXACTLY, so the accent the
 * user picks maps to the same integer --accent-h/s/l the core writes to <body>;
 * `hslToHex` is the inverse, used to seed the native color input from the
 * default accent token when the user has not overridden it.
 */

export interface Hsl {
  /** Hue, 0–360. */
  h: number;
  /** Saturation, 0–100. */
  s: number;
  /** Lightness, 0–100. */
  l: number;
}

/** Fable's default accent (tokens.css :root) — violet-indigo. */
export const DEFAULT_ACCENT_HSL: Hsl = { h: 254, s: 82, l: 68 };

/** Parse "#rrggbb" (or bare "rrggbb") to integer HSL; null on malformed input. */
export function hexToHsl(hex: string): Hsl | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m || !m[1]) return null;
  const int = parseInt(m[1], 16);
  const r = ((int >> 16) & 255) / 255;
  const g = ((int >> 8) & 255) / 255;
  const b = (int & 255) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l: Math.round(l * 100) };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h: number;
  if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
  else if (max === g) h = ((b - r) / d + 2) / 6;
  else h = ((r - g) / d + 4) / 6;
  return { h: Math.round(h * 360), s: Math.round(s * 100), l: Math.round(l * 100) };
}

/** Compose integer HSL back to "#rrggbb". Inverse of hexToHsl (± rounding). */
export function hslToHex(h: number, s: number, l: number): string {
  const hue = ((h % 360) + 360) % 360;
  const sat = clamp01(s / 100);
  const lig = clamp01(l / 100);
  const c = (1 - Math.abs(2 * lig - 1)) * sat;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = lig - c / 2;
  let r = 0;
  let g = 0;
  let b = 0;
  if (hue < 60) [r, g, b] = [c, x, 0];
  else if (hue < 120) [r, g, b] = [x, c, 0];
  else if (hue < 180) [r, g, b] = [0, c, x];
  else if (hue < 240) [r, g, b] = [0, x, c];
  else if (hue < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  return '#' + [r, g, b].map((v) => toHex(Math.round((v + m) * 255))).join('');
}

function clamp01(n: number): number {
  return n < 0 ? 0 : n > 1 ? 1 : n;
}

function toHex(n: number): string {
  return Math.max(0, Math.min(255, n)).toString(16).padStart(2, '0');
}

/** Normalize to "#rrggbb" lowercase, or return the input unchanged if invalid. */
export function normalizeHex(hex: string): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  return m && m[1] ? '#' + m[1].toLowerCase() : hex;
}

/** Hex to seed the color input from: the user's accent, or the Fable default. */
export function accentHexOrDefault(accentColor: string): string {
  if (accentColor && hexToHsl(accentColor)) return normalizeHex(accentColor);
  return hslToHex(DEFAULT_ACCENT_HSL.h, DEFAULT_ACCENT_HSL.s, DEFAULT_ACCENT_HSL.l);
}

/** Preset accent swatches offered in the Appearance tab (hex values). */
export const ACCENT_PRESETS: ReadonlyArray<{ label: string; hex: string }> = [
  { label: 'Violet (default)', hex: accentHexOrDefault('') },
  { label: 'Blue', hex: '#4b7bec' },
  { label: 'Cyan', hex: '#22b8cf' },
  { label: 'Green', hex: '#37b24d' },
  { label: 'Yellow', hex: '#f2b706' },
  { label: 'Orange', hex: '#f76707' },
  { label: 'Red', hex: '#e8590c' },
  { label: 'Pink', hex: '#e64980' },
];
