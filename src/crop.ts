// Crop and zoom a region so the reviewing agent can read fine print and verify
// box alignment without leaving the terminal.

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, extname, resolve } from "node:path";
import { createCanvas, loadImage } from "@napi-rs/canvas";

export interface CropOptions {
  out?: string;
  scale?: number;
  /** Nearest-neighbor sampling keeps original pixels crisp when zooming. */
  nearest?: boolean;
}

export interface CropResult {
  out: string;
  width: number;
  height: number;
}

/** Crop `rect` ([x, y, w, h], image pixels) and optionally zoom it. */
export async function cropImage(file: string, rect: [number, number, number, number], options: CropOptions = {}): Promise<CropResult> {
  const [x, y, w, h] = rect;
  if (![x, y, w, h].every((n) => Number.isFinite(n)) || w <= 0 || h <= 0) {
    throw new Error("--rect must be x,y,width,height with positive width and height");
  }
  const image = await loadImage(file);
  if (x < 0 || y < 0 || x + w > image.width || y + h > image.height) {
    throw new Error(`rect ${x},${y},${w},${h} is outside ${image.width}x${image.height}`);
  }
  const scale = options.scale && options.scale > 0 ? options.scale : 1;
  const width = Math.max(1, Math.round(w * scale));
  const height = Math.max(1, Math.round(h * scale));
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext("2d");
  ctx.imageSmoothingEnabled = !options.nearest;
  ctx.drawImage(image, x, y, w, h, 0, 0, width, height);

  const ext = extname(file).toLowerCase();
  const inputFormat = ext === ".jpg" || ext === ".jpeg" ? "jpeg" : ext === ".webp" ? "webp" : "png";
  const out = resolve(options.out ?? `${file.replace(/\.[^.]+$/, "")}-crop-${x}-${y}-${w}x${h}.${inputFormat === "jpeg" ? "jpg" : inputFormat}`);
  // The output extension wins so `--out x.png` never receives JPEG bytes.
  const outExt = extname(out).toLowerCase();
  const format = outExt === ".jpg" || outExt === ".jpeg" ? "jpeg" : outExt === ".webp" ? "webp" : outExt === ".png" ? "png" : inputFormat;
  mkdirSync(dirname(out), { recursive: true });
  const buffer =
    format === "png"
      ? canvas.toBuffer("image/png")
      : format === "jpeg"
        ? canvas.toBuffer("image/jpeg", 95)
        : canvas.toBuffer("image/webp", 95);
  writeFileSync(out, buffer);
  return { out, width, height };
}
