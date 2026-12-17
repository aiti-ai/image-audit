// Coordinate calibration without Python: image size plus dark-pixel row/column
// profiles, the same signal the original skill got from a PIL/numpy snippet.

import { createCanvas, loadImage } from "@napi-rs/canvas";

export interface InspectOptions {
  axis?: "rows" | "cols" | "both";
  /** Luminance below this counts as dark (0-255). */
  threshold?: number;
  /** Sample every N pixels. */
  step?: number;
  /** A sampled row/column joins a band when its dark ratio reaches this. */
  minRatio?: number;
}

export interface Band {
  start: number;
  end: number;
  /** Highest dark ratio inside the band. */
  peakRatio: number;
  /** Coordinate of that peak. */
  peak: number;
}

export interface InspectResult {
  image: string;
  width: number;
  height: number;
  threshold: number;
  step: number;
  minRatio: number;
  rows?: Band[];
  cols?: Band[];
}

function bands(ratioAt: (i: number) => number, length: number, step: number, minRatio: number): Band[] {
  const out: Band[] = [];
  let current: Band | null = null;
  for (let i = 0; i < length; i += step) {
    const ratio = ratioAt(i);
    if (ratio >= minRatio) {
      if (!current) current = { start: i, end: i + step - 1, peakRatio: ratio, peak: i };
      else {
        current.end = Math.min(i + step - 1, length - 1);
        if (ratio > current.peakRatio) {
          current.peakRatio = ratio;
          current.peak = i;
        }
      }
    } else if (current) {
      current.end = Math.min(current.end, length - 1);
      out.push(current);
      current = null;
    }
  }
  if (current) {
    current.end = Math.min(current.end, length - 1);
    out.push(current);
  }
  return out;
}

/** Load an image and profile its dark rows/columns. */
export async function inspectImage(file: string, options: InspectOptions = {}): Promise<InspectResult> {
  const image = await loadImage(file);
  const canvas = createCanvas(image.width, image.height);
  const ctx = canvas.getContext("2d");
  ctx.drawImage(image, 0, 0);
  const data = ctx.getImageData(0, 0, image.width, image.height).data;

  const threshold = options.threshold ?? 128;
  const step = Math.max(1, Math.round(options.step ?? 4));
  const minRatio = options.minRatio ?? 0.02;
  const axis = options.axis ?? "both";

  const rowRatio = (y: number): number => {
    let dark = 0;
    for (let x = 0; x < image.width; x++) {
      const i = (y * image.width + x) * 4;
      const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      if (lum < threshold) dark++;
    }
    return dark / image.width;
  };
  const colRatio = (x: number): number => {
    let dark = 0;
    for (let y = 0; y < image.height; y++) {
      const i = (y * image.width + x) * 4;
      const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      if (lum < threshold) dark++;
    }
    return dark / image.height;
  };

  const result: InspectResult = {
    image: file,
    width: image.width,
    height: image.height,
    threshold,
    step,
    minRatio,
  };
  if (axis === "rows" || axis === "both") result.rows = bands(rowRatio, image.height, step, minRatio);
  if (axis === "cols" || axis === "both") result.cols = bands(colRatio, image.width, step, minRatio);
  return result;
}

/** Human-readable inspection output. */
export function formatInspect(result: InspectResult): string {
  const lines = [`${result.image}  ${result.width}x${result.height}`, `threshold ${result.threshold} · step ${result.step} · min ratio ${result.minRatio}`];
  const section = (label: string, list: Band[] | undefined) => {
    if (!list) return;
    lines.push(`${label}:`);
    if (list.length === 0) lines.push("  (none)");
    for (const band of list) lines.push(`  ${band.start}-${band.end}  peak ${band.peak} (${band.peakRatio.toFixed(3)})`);
  };
  section("rows", result.rows);
  section("cols", result.cols);
  return lines.join("\n");
}
