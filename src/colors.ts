// Color parsing for annotation specs.
//
// Accepts named colors (`red`, `orange`, `blue`, `green`, `dark`, `grey`, `white`,
// `black`), `#rgb` / `#rrggbb`, `rgb(r, g, b)` and `[r, g, b]` tuples. Unknown
// values fall back to the caller-provided default instead of throwing, so a typo
// in a spec never kills an otherwise valid render (validateSpec warns about it).

export type RGB = [number, number, number];
export type ColorSpec = string | RGB;

export const NAMED_COLORS: Record<string, RGB> = {
  red: [200, 35, 35],
  orange: [218, 120, 0],
  amber: [218, 120, 0],
  blue: [0, 105, 200],
  green: [22, 140, 65],
  dark: [32, 36, 42],
  grey: [105, 112, 122],
  gray: [105, 112, 122],
  white: [255, 255, 255],
  black: [0, 0, 0],
};

export const DEFAULT_RED: RGB = NAMED_COLORS.red;
export const DEFAULT_DARK: RGB = NAMED_COLORS.dark;
export const DEFAULT_GREY: RGB = NAMED_COLORS.grey;

function clampChannel(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(255, Math.round(value)));
}

function parseHex(input: string): RGB | undefined {
  const hex = input.slice(1);
  if (hex.length === 3) {
    return [parseInt(hex[0] + hex[0], 16), parseInt(hex[1] + hex[1], 16), parseInt(hex[2] + hex[2], 16)];
  }
  if (hex.length === 6) {
    return [parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4, 6), 16)];
  }
  return undefined;
}

/** Parse one color spec; returns `fallback` for unknown values. */
export function parseColor(input: ColorSpec | undefined, fallback: RGB): RGB {
  if (input === undefined || input === null) return fallback;
  if (Array.isArray(input)) {
    if (input.length < 3) return fallback;
    return [clampChannel(input[0]), clampChannel(input[1]), clampChannel(input[2])];
  }
  if (typeof input !== "string") return fallback;
  const value = input.trim();
  if (value.startsWith("#")) return parseHex(value) ?? fallback;
  const rgb = value.match(/^rgba?\(\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)/i);
  if (rgb) return [clampChannel(Number(rgb[1])), clampChannel(Number(rgb[2])), clampChannel(Number(rgb[3]))];
  return NAMED_COLORS[value.toLowerCase()] ?? fallback;
}

/** True when the spec names a color this module understands. */
export function isKnownColor(input: ColorSpec | undefined): boolean {
  if (input === undefined || input === null) return true;
  if (Array.isArray(input)) return input.length >= 3 && input.every((n) => typeof n === "number");
  if (typeof input !== "string") return false;
  const value = input.trim();
  if (value.startsWith("#")) return /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(value);
  if (/^rgba?\(/i.test(value)) return true;
  return value.toLowerCase() in NAMED_COLORS;
}

/** `#rrggbb` form for canvas fill/stroke styles. */
export function toHex(rgb: RGB): string {
  return `#${rgb.map((c) => clampChannel(c).toString(16).padStart(2, "0")).join("")}`;
}
