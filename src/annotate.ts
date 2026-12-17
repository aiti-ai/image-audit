// Annotation renderer: draw numbered findings, badges, legend and summary back
// onto the reviewed image. The spec format stays compatible with the original
// Pillow script; the layout is measured first, so the canvas always fits.

import { mkdirSync, writeFileSync } from "node:fs";
import { basename, dirname, extname, resolve } from "node:path";
import { createCanvas, loadImage, type SKRSContext2D } from "@napi-rs/canvas";
import { DEFAULT_DARK, DEFAULT_GREY, DEFAULT_RED, parseColor, toHex, type RGB } from "./colors.js";
import { font, fontWarning, initFonts } from "./fonts.js";
import { validateSpec, type AnnotationSpec, type CheckSpec, type ItemSpec, type SummarySpec } from "./spec.js";
import { wrapText } from "./text.js";

export type OutputFormat = "png" | "jpeg" | "webp";

/** Thrown when the spec has errors, or warnings under --strict (CLI exit code 2). */
export class SpecValidationError extends Error {
  errors: string[];
  warnings: string[];

  constructor(message: string, errors: string[], warnings: string[]) {
    super(message);
    this.name = "SpecValidationError";
    this.errors = errors;
    this.warnings = warnings;
  }
}

export interface RenderOptions {
  /** Output path; overrides spec.out. */
  out?: string;
  /** png (default), jpeg or webp; inferred from the output extension when omitted. */
  format?: OutputFormat;
  /** JPEG/WebP quality, 1-100 (default 95). */
  quality?: number;
  /** Render at N× for crisp output (coordinates stay in image pixels). */
  scale?: number;
  font?: string;
  fontBold?: string;
  /** Treat spec warnings as errors. */
  strict?: boolean;
  quiet?: boolean;
}

export interface RenderResult {
  out: string;
  width: number;
  height: number;
  warnings: string[];
}

// Layout constants (logical units, before --scale).
const MARGIN = 20;
const TITLE_TOP = 16;
const SUBTITLE_TOP = 48;
const IMAGE_TOP = 78;
const PANEL_GAP = 24;
const PANEL_PAD = 14;
// Badge (2 * radius) + its gap, i.e. where item text starts inside the panel.
const PANEL_TEXT_INSET = 2 * 13 + 8;
// Space kept for a hanging CJK punctuation plus font-metric differences, so a
// wrapped line can never reach the panel border.
const PANEL_HANG_RESERVE = 16;
const PANEL_TOP = IMAGE_TOP - 10;
const SUMMARY_GAP = 18;
const MIN_HEIGHT = 320;
const BG: RGB = [244, 246, 249];
const WHITE: RGB = [255, 255, 255];
const PANEL_LINE: RGB = [220, 224, 230];

function formatFromPath(path: string): OutputFormat {
  const ext = extname(path).toLowerCase();
  if (ext === ".jpg" || ext === ".jpeg") return "jpeg";
  if (ext === ".webp") return "webp";
  return "png";
}

function defaultOut(image: string, format: OutputFormat): string {
  const ext = extname(image);
  const base = basename(image, ext);
  const suffix = format === "jpeg" ? "jpg" : format;
  return resolve(dirname(image), `${base}-annotated.${suffix}`);
}

function text(ctx: SKRSContext2D, value: string, x: number, y: number, size: number, bold: boolean, color: RGB): void {
  ctx.font = font(size, bold);
  ctx.fillStyle = toHex(color);
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillText(value, x, y);
}

/** Clip one heading line to maxWidth with an ellipsis (headings never wrap). */
function truncate(ctx: SKRSContext2D, value: string, maxWidth: number, size: number, bold: boolean): string {
  ctx.font = font(size, bold);
  if (ctx.measureText(value).width <= maxWidth) return value;
  const chars = [...value];
  while (chars.length > 0 && ctx.measureText(`${chars.join("")}…`).width > maxWidth) chars.pop();
  return `${chars.join("")}…`;
}

function roundedRect(
  ctx: SKRSContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
  fill?: RGB,
  stroke?: RGB,
  lineWidth = 1,
): void {
  const r = Math.max(0, Math.min(radius, w / 2, h / 2));
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  if (fill) {
    ctx.fillStyle = toHex(fill);
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = toHex(stroke);
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
}

function dashedRect(ctx: SKRSContext2D, x: number, y: number, w: number, h: number, color: RGB, width: number): void {
  const dashLine = (x1: number, y1: number, x2: number, y2: number) => {
    const length = Math.hypot(x2 - x1, y2 - y1);
    if (length === 0) return;
    for (let offset = 0; offset < length; offset += 10) {
      const t0 = offset / length;
      const t1 = Math.min((offset + 5) / length, 1);
      ctx.beginPath();
      ctx.moveTo(x1 + (x2 - x1) * t0, y1 + (y2 - y1) * t0);
      ctx.lineTo(x1 + (x2 - x1) * t1, y1 + (y2 - y1) * t1);
      ctx.strokeStyle = toHex(color);
      ctx.lineWidth = width;
      ctx.stroke();
    }
  };
  dashLine(x, y, x + w, y);
  dashLine(x + w, y, x + w, y + h);
  dashLine(x + w, y + h, x, y + h);
  dashLine(x, y + h, x, y);
}

function badge(ctx: SKRSContext2D, cx: number, cy: number, n: number, color: RGB, radius = 13, fontSize = 14): void {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fillStyle = toHex(color);
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = toHex(WHITE);
  ctx.stroke();
  ctx.font = font(fontSize, true);
  ctx.fillStyle = toHex(WHITE);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(String(n), cx, cy + 1);
  ctx.restore();
}

function check(ctx: SKRSContext2D, cx: number, cy: number, radius = 9): void {
  const green: RGB = [22, 140, 65];
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fillStyle = toHex(green);
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = toHex(WHITE);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx - radius * 0.45, cy + radius * 0.05);
  ctx.lineTo(cx - radius * 0.08, cy + radius * 0.42);
  ctx.lineTo(cx + radius * 0.48, cy - radius * 0.38);
  ctx.strokeStyle = toHex(WHITE);
  ctx.lineWidth = 3;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.stroke();
  ctx.restore();
}

function itemTitleColor(color: RGB): RGB {
  // Orange titles need more contrast on white than the raw amber.
  return color[0] === 218 && color[1] === 120 && color[2] === 0 ? [170, 85, 0] : color;
}

interface MeasuredSummary {
  lines: string[];
  color: RGB;
}

/**
 * Render one annotation spec to an image file. Throws on spec errors (and on
 * warnings when `strict`), returns the output path, pixel size and warnings.
 */
export async function renderAnnotation(spec: AnnotationSpec, options: RenderOptions = {}): Promise<RenderResult> {
  initFonts({ regular: options.font, bold: options.fontBold });
  const image = await loadImage(spec.image);
  const validation = validateSpec(spec, { width: image.width, height: image.height });
  if (validation.errors.length > 0) {
    throw new SpecValidationError(`invalid spec:\n- ${validation.errors.join("\n- ")}`, validation.errors, validation.warnings);
  }
  if (options.strict && validation.warnings.length > 0) {
    throw new SpecValidationError(`spec warnings (--strict):\n- ${validation.warnings.join("\n- ")}`, validation.errors, validation.warnings);
  }
  const warnings = [...validation.warnings];
  const fontHint = fontWarning();
  if (fontHint) warnings.push(fontHint);

  const panelWidth = Math.round(spec.panel_width ?? 566);
  const panelX = MARGIN + image.width + PANEL_GAP;
  const panelTextX = panelX + PANEL_PAD;
  const panelTextWidth = Math.max(20, panelWidth - PANEL_TEXT_INSET - PANEL_PAD - PANEL_HANG_RESERVE);

  // A scratch context measures everything before the real canvas exists.
  const scratch = createCanvas(1, 1).getContext("2d");

  // Legend height.
  const items: ItemSpec[] = spec.items ?? [];
  const itemLayouts = items.map((item) => {
    scratch.font = font(15, true);
    const titleLines = wrapText(scratch, item.title ?? "", panelTextWidth);
    scratch.font = font(13, false);
    const detailLines = wrapText(scratch, item.detail ?? "", panelTextWidth);
    return { item, titleLines, detailLines };
  });
  // Legend height: the title wraps too, so a long heading cannot leave the panel.
  scratch.font = font(18, true);
  const legendTitleLines = wrapText(scratch, spec.legend_title ?? "Findings (numbers match the image)", panelWidth - PANEL_PAD * 2 - PANEL_HANG_RESERVE);
  let legendBottom = IMAGE_TOP + legendTitleLines.length * 24 + 10;
  for (const layout of itemLayouts) {
    legendBottom += layout.titleLines.length * 21 + layout.detailLines.length * 18 + 10;
  }

  // Summary card height.
  const summary: SummarySpec[] = spec.summary ?? [];
  scratch.font = font(12, false);
  const measuredSummary: MeasuredSummary[] = summary.map((entry) => ({
    lines: wrapText(scratch, entry.text ?? "", image.width - 28),
    color: parseColor(entry.color, DEFAULT_DARK),
  }));
  const summaryInner = measuredSummary.reduce((total, entry) => total + entry.lines.length * 17 + 3, 0);
  const summaryHeight = summary.length > 0 ? Math.max(80, 38 + summaryInner + 10) : 0;

  // Logical canvas size: the tallest of image + summary, legend panel, minimum.
  const imageBottom = IMAGE_TOP + image.height;
  const summaryTop = imageBottom + SUMMARY_GAP;
  const summaryBottom = summary.length > 0 ? summaryTop + summaryHeight + 18 : imageBottom + 20;
  const panelBottom = legendBottom + 14;
  const logicalWidth = MARGIN + image.width + PANEL_GAP + panelWidth + MARGIN;
  const logicalHeight = Math.max(summaryBottom, panelBottom, MIN_HEIGHT);

  const scale = options.scale && options.scale > 0 ? options.scale : 1;
  const canvas = createCanvas(Math.round(logicalWidth * scale), Math.round(logicalHeight * scale));
  const ctx = canvas.getContext("2d");
  ctx.scale(scale, scale);

  // Background, heading, image.
  ctx.fillStyle = toHex(BG);
  ctx.fillRect(0, 0, logicalWidth, logicalHeight);
  text(ctx, truncate(ctx, spec.title ?? "Compliance review annotation", logicalWidth - MARGIN * 2, 24, true), MARGIN, TITLE_TOP, 24, true, DEFAULT_DARK);
  text(ctx, truncate(ctx, spec.subtitle ?? "Red/orange boxes = fix or verify; green check = field is fine", logicalWidth - MARGIN * 2, 14, false), MARGIN, SUBTITLE_TOP, 14, false, DEFAULT_GREY);
  ctx.drawImage(image, MARGIN, IMAGE_TOP);

  // Boxes, badges, short labels.
  for (const box of spec.boxes ?? []) {
    const color = parseColor(box.color, DEFAULT_RED);
    if (box.rect) {
      const [x1, y1, x2, y2] = box.rect;
      const x = MARGIN + x1;
      const y = IMAGE_TOP + y1;
      const w = x2 - x1;
      const h = y2 - y1;
      if (box.dashed) dashedRect(ctx, x, y, w, h, color, box.width ?? 2);
      else roundedRect(ctx, x, y, w, h, box.radius ?? 8, undefined, color, box.width ?? 3);
    }
    if (box.n !== undefined && box.badge !== false) {
      const [bx, by] = Array.isArray(box.badge)
        ? [box.badge[0], box.badge[1]]
        : box.rect
          ? [Math.max(10, box.rect[0] - 12), Math.max(10, box.rect[1] + 14)]
          : [10, 10];
      badge(ctx, MARGIN + bx, IMAGE_TOP + by, box.n, parseColor(box.badge_color, color), box.badge_r ?? 13, box.badge_fs ?? 14);
    }
    if (box.text) {
      const [tx, ty] = box.text_pos ?? [box.rect?.[0] ?? 0, (box.rect?.[3] ?? 0) + 4];
      text(ctx, box.text, MARGIN + tx, IMAGE_TOP + ty, box.text_size ?? 10, true, parseColor(box.text_color, color));
    }
  }

  // Green checks.
  for (const entry of (spec.checks ?? []) as CheckSpec[]) {
    check(ctx, MARGIN + entry[0], IMAGE_TOP + entry[1], entry[2] ?? 9);
  }

  // Legend panel.
  roundedRect(ctx, panelX, PANEL_TOP, panelWidth, logicalHeight - PANEL_TOP - 14, 12, WHITE, PANEL_LINE, 1);
  let y = IMAGE_TOP;
  for (const line of legendTitleLines) {
    text(ctx, line, panelTextX, y, 18, true, DEFAULT_DARK);
    y += 24;
  }
  y += 10;
  for (const { item, titleLines, detailLines } of itemLayouts) {
    const color = parseColor(item.color, DEFAULT_GREY);
    const radius = 13;
    const cx = panelTextX + radius;
    const cy = y + 11;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fillStyle = toHex(color);
    ctx.fill();
    ctx.font = font(13, true);
    ctx.fillStyle = toHex(WHITE);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String(item.n), cx, cy + 1);
    ctx.textAlign = "left";
    ctx.textBaseline = "top";

    const tx = panelTextX + radius * 2 + 8;
    let ty = y - 2;
    for (const line of titleLines) {
      text(ctx, line, tx, ty, 15, true, itemTitleColor(color));
      ty += 21;
    }
    for (const line of detailLines) {
      text(ctx, line, tx, ty, 13, false, DEFAULT_DARK);
      ty += 18;
    }
    y = ty + 10;
  }

  // Bottom summary card.
  if (summary.length > 0) {
    roundedRect(ctx, MARGIN, summaryTop, image.width, summaryHeight, 10, WHITE, PANEL_LINE, 1);
    text(ctx, truncate(ctx, spec.summary_title ?? "Conclusion and fix order", image.width - 28, 17, true), MARGIN + 14, summaryTop + 10, 17, true, DEFAULT_DARK);
    let fy = summaryTop + 38;
    for (const entry of measuredSummary) {
      for (const line of entry.lines) {
        text(ctx, line, MARGIN + 14, fy, 12, false, entry.color);
        fy += 17;
      }
      fy += 3;
    }
  }

  // Encode and write.
  const requestedOut = options.out ?? spec.out;
  const format = options.format ?? (requestedOut ? formatFromPath(requestedOut) : "png");
  const out = requestedOut ? resolve(requestedOut) : defaultOut(spec.image, format);
  mkdirSync(dirname(out), { recursive: true });
  const quality = Math.max(1, Math.min(100, Math.round(options.quality ?? 95)));
  let buffer: Buffer;
  if (format === "png") buffer = canvas.toBuffer("image/png");
  else if (format === "jpeg") buffer = canvas.toBuffer("image/jpeg", quality);
  else buffer = canvas.toBuffer("image/webp", quality);
  writeFileSync(out, buffer);

  return { out, width: canvas.width, height: canvas.height, warnings };
}
