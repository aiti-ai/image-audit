// Annotation spec: the JSON contract shared by the CLI, the library and the
// agent skill. Field names stay compatible with the original Pillow script
// (image/out/title/boxes/checks/items/summary), with a few additions.

import { isKnownColor, type ColorSpec } from "./colors.js";
import { fileExists } from "./io.js";

export type { ColorSpec };

export interface BoxSpec {
  n?: number;
  rect?: [number, number, number, number];
  color?: ColorSpec;
  width?: number;
  dashed?: boolean;
  radius?: number;
  badge?: boolean | [number, number];
  badge_color?: ColorSpec;
  badge_r?: number;
  badge_fs?: number;
  text?: string;
  text_pos?: [number, number];
  text_color?: ColorSpec;
  text_size?: number;
}

export type CheckSpec = [number, number] | [number, number, number];

export interface ItemSpec {
  n: number;
  color?: ColorSpec;
  title?: string;
  detail?: string;
}

export interface SummarySpec {
  text: string;
  color?: ColorSpec;
}

export interface AnnotationSpec {
  image: string;
  out?: string;
  title?: string;
  subtitle?: string;
  legend_title?: string;
  summary_title?: string;
  panel_width?: number;
  boxes?: BoxSpec[];
  checks?: CheckSpec[];
  items?: ItemSpec[];
  summary?: SummarySpec[];
}

export interface ImageSize {
  width: number;
  height: number;
}

export interface SpecIssue {
  level: "error" | "warning";
  message: string;
}

export interface SpecValidation {
  errors: string[];
  warnings: string[];
  issues: SpecIssue[];
}

function isNumberPair(value: unknown): value is [number, number] {
  return Array.isArray(value) && value.length >= 2 && value.slice(0, 2).every((n) => typeof n === "number" && Number.isFinite(n));
}

function isRect(value: unknown): value is [number, number, number, number] {
  return Array.isArray(value) && value.length === 4 && value.every((n) => typeof n === "number" && Number.isFinite(n));
}

function insideRect(rect: [number, number, number, number], size: ImageSize): boolean {
  const [x1, y1, x2, y2] = rect;
  return x1 >= 0 && y1 >= 0 && x2 <= size.width && y2 <= size.height;
}

/** Effective badge center for one box (mirrors the renderer's default). */
export function badgeCenter(box: BoxSpec): [number, number] | undefined {
  if (box.n === undefined || box.badge === false) return undefined;
  if (Array.isArray(box.badge)) return [box.badge[0], box.badge[1]];
  if (!box.rect) return undefined;
  return [Math.max(10, box.rect[0] - 12), Math.max(10, box.rect[1] + 14)];
}

/**
 * Static validation. Pass the image size when it is known to get bounds and
 * badge-collision checks; without it only the structural checks run.
 */
export function validateSpec(spec: AnnotationSpec, imageSize?: ImageSize): SpecValidation {
  const issues: SpecIssue[] = [];
  const error = (message: string) => issues.push({ level: "error", message });
  const warn = (message: string) => issues.push({ level: "warning", message });

  if (!spec || typeof spec !== "object") {
    error("spec must be a JSON object");
  } else {
    if (!spec.image || typeof spec.image !== "string") error("`image` is required");
    else if (!fileExists(spec.image)) error(`image not found: ${spec.image}`);
    if (spec.panel_width !== undefined && (!(spec.panel_width > 0) || !Number.isFinite(spec.panel_width))) {
      error("`panel_width` must be a positive number");
    }
    if (spec.boxes !== undefined && !Array.isArray(spec.boxes)) error("`boxes` must be an array");
    if (spec.items !== undefined && !Array.isArray(spec.items)) error("`items` must be an array");
    if (spec.summary !== undefined && !Array.isArray(spec.summary)) error("`summary` must be an array");
    if (spec.checks !== undefined && !Array.isArray(spec.checks)) error("`checks` must be an array");

    const boxes = Array.isArray(spec.boxes) ? spec.boxes : [];
    const items = Array.isArray(spec.items) ? spec.items : [];
    const checks = Array.isArray(spec.checks) ? spec.checks : [];
    const summary = Array.isArray(spec.summary) ? spec.summary : [];

    boxes.forEach((box, i) => {
      const at = `boxes[${i}]`;
      if (!box || typeof box !== "object") {
        error(`${at} must be an object`);
        return;
      }
      if (box.rect !== undefined && !isRect(box.rect)) {
        error(`${at}.rect must be [x1, y1, x2, y2] numbers`);
      } else if (box.rect) {
        const [x1, y1, x2, y2] = box.rect;
        if (x2 <= x1 || y2 <= y1) error(`${at}.rect must satisfy x2 > x1 and y2 > y1`);
        if (imageSize && !insideRect(box.rect, imageSize)) {
          warn(`${at}.rect is outside the image (${imageSize.width}x${imageSize.height})`);
        }
      }
      if (box.n !== undefined && (!Number.isInteger(box.n) || box.n < 1)) error(`${at}.n must be a positive integer`);
      if (box.badge !== undefined && box.badge !== true && box.badge !== false && !isNumberPair(box.badge)) {
        error(`${at}.badge must be a boolean or [x, y]`);
      }
      if (imageSize && isNumberPair(box.badge) && (box.badge[0] < 0 || box.badge[1] < 0 || box.badge[0] > imageSize.width || box.badge[1] > imageSize.height)) {
        warn(`${at}.badge is outside the image`);
      }
      if (box.text && box.text_pos === undefined && box.rect === undefined) {
        warn(`${at}.text has neither text_pos nor rect; using the image origin`);
      }
      for (const key of ["color", "badge_color", "text_color"] as const) {
        if (box[key] !== undefined && !isKnownColor(box[key])) warn(`${at}.${key} is not a known color: ${String(box[key])}`);
      }
      if (box.width !== undefined && !(box.width > 0)) warn(`${at}.width should be positive`);
      if (box.text_size !== undefined && !(box.text_size > 0)) warn(`${at}.text_size should be positive`);
    });

    const badgeBoxes = boxes.filter((b) => badgeCenter(b));
    for (let i = 0; i < badgeBoxes.length; i++) {
      for (let j = i + 1; j < badgeBoxes.length; j++) {
        const a = badgeBoxes[i];
        const b = badgeBoxes[j];
        if (a.n === b.n) continue; // repeated boxes for one finding are intentional
        const ca = badgeCenter(a)!;
        const cb = badgeCenter(b)!;
        const ra = a.badge_r ?? 13;
        const rb = b.badge_r ?? 13;
        const dist = Math.hypot(ca[0] - cb[0], ca[1] - cb[1]);
        if (dist < ra + rb) warn(`badges ${a.n} and ${b.n} overlap (distance ${dist.toFixed(0)} < ${ra + rb})`);
      }
    }

    const itemNumbers = new Map<number, number>();
    items.forEach((item, i) => {
      const at = `items[${i}]`;
      if (!item || typeof item !== "object") {
        error(`${at} must be an object`);
        return;
      }
      if (!Number.isInteger(item.n) || item.n < 1) error(`${at}.n must be a positive integer`);
      else itemNumbers.set(item.n, (itemNumbers.get(item.n) ?? 0) + 1);
      if (item.color !== undefined && !isKnownColor(item.color)) warn(`${at}.color is not a known color: ${String(item.color)}`);
    });
    for (const [n, count] of itemNumbers) if (count > 1) warn(`items has duplicate n=${n} (${count} times)`);

    const referenced = new Set<number>();
    for (const box of boxes) if (box.n !== undefined) referenced.add(box.n);
    for (const [n] of itemNumbers) if (!referenced.has(n)) warn(`items n=${n} has no matching box`);
    for (const n of referenced) if (!itemNumbers.has(n)) warn(`boxes n=${n} has no matching legend item`);

    checks.forEach((check, i) => {
      const at = `checks[${i}]`;
      if (!isNumberPair(check)) error(`${at} must be [x, y] or [x, y, radius]`);
      else if (imageSize && (check[0] < 0 || check[1] < 0 || check[0] > imageSize.width || check[1] > imageSize.height)) {
        warn(`${at} is outside the image`);
      }
    });

    summary.forEach((entry, i) => {
      const at = `summary[${i}]`;
      if (!entry || typeof entry !== "object" || typeof entry.text !== "string" || !entry.text.trim()) {
        error(`${at}.text is required`);
      } else if (entry.color !== undefined && !isKnownColor(entry.color)) {
        warn(`${at}.color is not a known color: ${String(entry.color)}`);
      }
    });

    if (boxes.length === 0 && checks.length === 0 && summary.length === 0) {
      warn("nothing to annotate: no boxes, checks or summary");
    }
  }

  const errors = issues.filter((i) => i.level === "error").map((i) => i.message);
  const warnings = issues.filter((i) => i.level === "warning").map((i) => i.message);
  return { errors, warnings, issues };
}
