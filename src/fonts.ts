// Cross-platform CJK font discovery for @napi-rs/canvas.
//
// No font is bundled (size + license): we register the first existing system
// font, and IMAGE_AUDIT_FONT / --font override it. On a bare container without
// CJK fonts, Latin text still renders with the canvas default; install
// fonts-noto-cjk (or pass a font file) for Chinese.

import { existsSync } from "node:fs";
import { GlobalFonts } from "@napi-rs/canvas";

export interface FontOptions {
  regular?: string;
  bold?: string;
}

interface FontState {
  initialized: boolean;
  family: string;
  boldFamily: string;
  regular: string | null;
  bold: string | null;
}

const state: FontState = {
  initialized: false,
  family: "sans-serif",
  boldFamily: "sans-serif",
  regular: null,
  bold: null,
};

const WINDOWS_CANDIDATES = [
  "C:/Windows/Fonts/msyh.ttc",
  "C:/Windows/Fonts/msyh.ttf",
  "C:/Windows/Fonts/simhei.ttf",
  "C:/Windows/Fonts/simsun.ttc",
];
const WINDOWS_BOLD = ["C:/Windows/Fonts/msyhbd.ttc", "C:/Windows/Fonts/msyhbd.ttf", "C:/Windows/Fonts/simhei.ttf"];

const MAC_CANDIDATES = [
  "/System/Library/Fonts/PingFang.ttc",
  "/System/Library/Fonts/STHeiti Medium.ttc",
  "/System/Library/Fonts/Supplemental/Arial Unicode.ttf",
];
const MAC_BOLD = ["/System/Library/Fonts/PingFang.ttc", "/System/Library/Fonts/STHeiti Medium.ttc"];

const LINUX_CANDIDATES = [
  "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc",
  "/usr/share/fonts/truetype/wqy/wqy-microhei.ttc",
  "/usr/share/fonts/truetype/wqy/wqy-zenhei.ttc",
  "/usr/share/fonts/truetype/arphic/uming.ttc",
  "/usr/share/fonts/opentype/msfonts/simhei.ttf",
];
const LINUX_BOLD = [
  "/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc",
  "/usr/share/fonts/truetype/wqy/wqy-microhei.ttc",
  "/usr/share/fonts/truetype/wqy/wqy-zenhei.ttc",
  "/usr/share/fonts/opentype/msfonts/simhei.ttf",
];

function firstExisting(candidates: string[]): string | null {
  for (const candidate of candidates) {
    try {
      if (candidate && existsSync(candidate)) return candidate;
    } catch {
      // unreadable path: try the next one
    }
  }
  return null;
}

function platformCandidates(): { regular: string[]; bold: string[] } {
  if (process.platform === "win32") return { regular: WINDOWS_CANDIDATES, bold: WINDOWS_BOLD };
  if (process.platform === "darwin") return { regular: MAC_CANDIDATES, bold: MAC_BOLD };
  return { regular: LINUX_CANDIDATES, bold: LINUX_BOLD };
}

/**
 * Register the best available font once per process. Returns the resolved
 * families so callers (and diagnostics) know what was picked.
 */
export function initFonts(options: FontOptions = {}): { family: string; boldFamily: string; regular: string | null; bold: string | null } {
  if (state.initialized) return { family: state.family, boldFamily: state.boldFamily, regular: state.regular, bold: state.bold };
  state.initialized = true;

  const platform = platformCandidates();
  const regular = firstExisting([options.regular ?? "", process.env.IMAGE_AUDIT_FONT ?? "", ...platform.regular]);
  const bold = firstExisting([options.bold ?? "", process.env.IMAGE_AUDIT_FONT_BOLD ?? "", ...platform.bold]) ?? regular;

  if (regular) {
    try {
      GlobalFonts.registerFromPath(regular, "ImageAuditSans");
      state.family = "ImageAuditSans";
      state.regular = regular;
    } catch {
      state.family = "sans-serif";
    }
  }
  if (bold) {
    try {
      GlobalFonts.registerFromPath(bold, "ImageAuditSansBold");
      state.boldFamily = "ImageAuditSansBold";
      state.bold = bold;
    } catch {
      state.boldFamily = state.family;
    }
  } else {
    state.boldFamily = state.family;
  }

  return { family: state.family, boldFamily: state.boldFamily, regular: state.regular, bold: state.bold };
}

/** Canvas `font` shorthand for a size/bold pair. */
export function font(size: number, bold = false): string {
  const family = bold ? state.boldFamily : state.family;
  return `${size}px ${family}`;
}

/** One-line hint when no CJK-capable font was found (null when fine). */
export function fontWarning(): string | null {
  if (!state.initialized) return null;
  if (state.family !== "sans-serif") return null;
  return "no system font found; pass --font <path> (or set IMAGE_AUDIT_FONT) if CJK text renders as boxes";
}
