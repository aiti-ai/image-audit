#!/usr/bin/env node
// image-audit CLI: annotate, inspect, crop and validate image review specs.

import { dirname, isAbsolute, resolve } from "node:path";
import { loadImage } from "@napi-rs/canvas";
import { fileExists, readTextFile, writeOutputFile } from "./io.js";
import { renderAnnotation, SpecValidationError, type OutputFormat } from "./annotate.js";
import { cropImage } from "./crop.js";
import { formatInspect, inspectImage } from "./inspect.js";
import { validateSpec, type AnnotationSpec } from "./spec.js";

const VERSION = (() => {
  try {
    return (JSON.parse(readTextFile(new URL("../package.json", import.meta.url))) as { version?: string }).version ?? "0.0.0";
  } catch {
    return "0.0.0";
  }
})();

const USAGE = `image-audit v${VERSION} - image compliance review and annotation

Usage:
  image-audit annotate <spec.json> [options]   Render the annotated image
  image-audit inspect <image> [options]        Image size + dark row/column profile
  image-audit crop <image> --rect x,y,w,h      Crop (and zoom) a region for self-check
  image-audit validate <spec.json> [options]   Validate a spec without rendering
  image-audit init [options]                   Write a starter spec

Common options:
  --json                 Machine-readable output
  --font <path>          Regular font file (CJK-capable); env IMAGE_AUDIT_FONT
  --font-bold <path>     Bold font file; env IMAGE_AUDIT_FONT_BOLD
  -h, --help             This help
  -V, --version          Version

annotate options:
  --out <path>           Output file (overrides spec.out; default <image>-annotated.<ext>)
  --format <fmt>         png | jpeg | webp (default: from the output extension, else png)
  --quality <1-100>      JPEG/WebP quality (default 95)
  --scale <n>            Render at n× for crisp output (coordinates stay in image pixels)
  --strict               Treat spec warnings as failures (exit code 2)
  --quiet                Do not print warnings

inspect options:
  --axis <rows|cols|both> Which profile (default both)
  --threshold <0-255>    Dark threshold (default 128)
  --step <n>             Sample every n pixels (default 4)
  --min-ratio <0-1>      Minimum dark ratio for a band (default 0.02)

crop options:
  --rect x,y,w,h         Region in image pixels (required)
  --scale <n>            Zoom factor (default 1)
  --out <path>           Output file (default <image>-crop-x-y-wxh.png)
  --nearest              Nearest-neighbor sampling (crisp pixels)

validate options:
  --strict               Warnings also fail (exit code 2)

init options:
  --out <path>           Target file (default spec.json)
  --force                Overwrite an existing file

Exit codes: 0 ok · 1 usage/IO/render error · 2 spec validation failed
`;

interface ParsedArgs {
  positionals: string[];
  flags: Map<string, string | boolean>;
}

function parseArgs(argv: string[]): ParsedArgs {
  const positionals: string[] = [];
  const flags = new Map<string, string | boolean>();
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--") {
      positionals.push(...argv.slice(i + 1));
      break;
    }
    if (arg.startsWith("--")) {
      const eq = arg.indexOf("=");
      const key = eq >= 0 ? arg.slice(2, eq) : arg.slice(2);
      if (eq >= 0) {
        flags.set(key, arg.slice(eq + 1));
      } else if (i + 1 < argv.length && !argv[i + 1].startsWith("-")) {
        flags.set(key, argv[++i]);
      } else {
        flags.set(key, true);
      }
    } else if (arg.startsWith("-") && arg.length > 1) {
      const key = arg.slice(1);
      if (i + 1 < argv.length && !argv[i + 1].startsWith("-")) flags.set(key, argv[++i]);
      else flags.set(key, true);
    } else {
      positionals.push(arg);
    }
  }
  return { positionals, flags };
}

function stringFlag(parsed: ParsedArgs, key: string): string | undefined {
  const value = parsed.flags.get(key);
  return typeof value === "string" ? value : undefined;
}

function outFlag(parsed: ParsedArgs): string | undefined {
  return stringFlag(parsed, "out") ?? stringFlag(parsed, "o");
}

function numberFlag(parsed: ParsedArgs, key: string): number | undefined {
  const value = stringFlag(parsed, key);
  if (value === undefined) return undefined;
  const n = Number(value);
  if (!Number.isFinite(n)) throw new Error(`--${key} expects a number, got: ${value}`);
  return n;
}

function hasFlag(parsed: ParsedArgs, key: string): boolean {
  return parsed.flags.has(key);
}

function parseRect(value: string | undefined): [number, number, number, number] {
  if (!value) throw new Error("--rect x,y,w,h is required");
  const parts = value.split(",").map((p) => Number(p.trim()));
  if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n))) {
    throw new Error(`--rect must be x,y,w,h (numbers), got: ${value}`);
  }
  return [parts[0], parts[1], parts[2], parts[3]];
}

function loadSpec(path: string): AnnotationSpec {
  const spec = JSON.parse(readTextFile(path)) as AnnotationSpec;
  // Relative image/out paths are resolved against the spec file, not the cwd.
  const base = dirname(resolve(path));
  if (spec.image && !isAbsolute(spec.image)) spec.image = resolve(base, spec.image);
  if (spec.out && !isAbsolute(spec.out)) spec.out = resolve(base, spec.out);
  return spec;
}

async function imageSize(path: string): Promise<{ width: number; height: number } | undefined> {
  try {
    const image = await loadImage(path);
    return { width: image.width, height: image.height };
  } catch {
    return undefined;
  }
}

function printWarnings(warnings: string[], quiet: boolean): void {
  if (quiet) return;
  for (const warning of warnings) console.error(`warning: ${warning}`);
}

function templateSpec(): AnnotationSpec {
  return {
    image: "./original.png",
    out: "./annotated.png",
    title: "Specification review annotation",
    subtitle: "Red/orange boxes = fix or verify; green check = field is fine",
    legend_title: "Findings (numbers match the image)",
    boxes: [
      { n: 1, rect: [40, 40, 240, 120], color: "red", width: 3 },
      { n: 1, rect: [30, 30, 250, 130], color: "red", dashed: true, width: 2, badge: false },
    ],
    checks: [[300, 80]],
    items: [
      {
        n: 1,
        color: "red",
        title: "Short finding title",
        detail: "Clause reference + what to change. Keep it short and actionable.",
      },
    ],
    summary: [
      { text: "1. Fix the hard failures first.", color: "red" },
      { text: "2. Then verify the ambiguous items.", color: "orange" },
    ],
  };
}

async function run(argv: string[]): Promise<number> {
  if (argv.length === 0 || argv[0] === "-h" || argv[0] === "--help" || argv[0] === "help") {
    console.log(USAGE);
    return 0;
  }
  if (argv[0] === "-V" || argv[0] === "--version" || argv[0] === "version") {
    console.log(VERSION);
    return 0;
  }
  if (argv.includes("-h") || argv.includes("--help")) {
    console.log(USAGE);
    return 0;
  }

  const command = argv[0];
  const parsed = parseArgs(argv.slice(1));
  const json = hasFlag(parsed, "json");
  const quiet = hasFlag(parsed, "quiet");

  switch (command) {
    case "annotate": {
      const specPath = parsed.positionals[0];
      if (!specPath) throw new Error("annotate needs a spec file");
      const spec = loadSpec(specPath);
      const format = stringFlag(parsed, "format");
      if (format && format !== "png" && format !== "jpeg" && format !== "webp") {
        throw new Error(`--format must be png, jpeg or webp, got: ${format}`);
      }
      const result = await renderAnnotation(spec, {
        out: outFlag(parsed),
        format: format as OutputFormat | undefined,
        quality: numberFlag(parsed, "quality"),
        scale: numberFlag(parsed, "scale"),
        font: stringFlag(parsed, "font") ?? process.env.IMAGE_AUDIT_FONT,
        fontBold: stringFlag(parsed, "font-bold") ?? process.env.IMAGE_AUDIT_FONT_BOLD,
        strict: hasFlag(parsed, "strict"),
        quiet,
      });
      printWarnings(result.warnings, quiet);
      if (json) console.log(JSON.stringify(result, null, 2));
      else console.log(`${result.out} ${result.width}x${result.height}`);
      return 0;
    }

    case "inspect": {
      const file = parsed.positionals[0];
      if (!file) throw new Error("inspect needs an image file");
      const axis = stringFlag(parsed, "axis");
      if (axis && axis !== "rows" && axis !== "cols" && axis !== "both") throw new Error(`--axis must be rows, cols or both, got: ${axis}`);
      const result = await inspectImage(file, {
        axis: axis as "rows" | "cols" | "both" | undefined,
        threshold: numberFlag(parsed, "threshold"),
        step: numberFlag(parsed, "step"),
        minRatio: numberFlag(parsed, "min-ratio"),
      });
      console.log(json ? JSON.stringify(result, null, 2) : formatInspect(result));
      return 0;
    }

    case "crop": {
      const file = parsed.positionals[0];
      if (!file) throw new Error("crop needs an image file");
      const result = await cropImage(file, parseRect(stringFlag(parsed, "rect")), {
        out: outFlag(parsed),
        scale: numberFlag(parsed, "scale"),
        nearest: hasFlag(parsed, "nearest"),
      });
      console.log(json ? JSON.stringify(result, null, 2) : `${result.out} ${result.width}x${result.height}`);
      return 0;
    }

    case "validate": {
      const specPath = parsed.positionals[0];
      if (!specPath) throw new Error("validate needs a spec file");
      const spec = loadSpec(specPath);
      const size = spec.image ? await imageSize(spec.image) : undefined;
      const validation = validateSpec(spec, size);
      const issues = [...validation.issues];
      if (spec.image && fileExists(spec.image) && !size) {
        issues.push({ level: "error", message: `image could not be decoded: ${spec.image}` });
      }
      const result = {
        errors: issues.filter((i) => i.level === "error").map((i) => i.message),
        warnings: issues.filter((i) => i.level === "warning").map((i) => i.message),
        issues,
      };
      const strict = hasFlag(parsed, "strict");
      if (json) {
        console.log(JSON.stringify({ ...result, size: size ?? null }, null, 2));
      } else {
        for (const issue of result.issues) console.log(`${issue.level === "error" ? "ERROR" : "WARN "} ${issue.message}`);
        if (result.issues.length === 0) console.log("ok");
      }
      return result.errors.length > 0 || (strict && result.warnings.length > 0) ? 2 : 0;
    }

    case "init": {
      const out = resolve(outFlag(parsed) ?? "spec.json");
      if (fileExists(out) && !hasFlag(parsed, "force")) throw new Error(`${out} already exists (use --force to overwrite)`);
      writeOutputFile(out, `${JSON.stringify(templateSpec(), null, 2)}\n`);
      console.log(out);
      return 0;
    }

    default:
      throw new Error(`unknown command: ${command}\n\n${USAGE}`);
  }
}

try {
  process.exitCode = await run(process.argv.slice(2));
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  console.error(message.startsWith("invalid spec") || message.startsWith("spec warnings") ? message : `error: ${message}`);
  if (error instanceof SpecValidationError) process.exitCode = 2;
  else if (process.exitCode === undefined) process.exitCode = 1;
}
