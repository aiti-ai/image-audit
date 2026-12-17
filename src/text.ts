// CJK-aware text wrapping on top of canvas measureText.
//
// Latin words/numbers stay intact, CJK (and other non-space scripts) may break
// between characters, explicit newlines are preserved, and closing punctuation
// is not allowed to start a line (it hangs on the previous line).

export interface MeasurableContext {
  font: string;
  measureText(text: string): { width: number };
}

const WORD = /^[A-Za-z0-9]$/;
const NO_LINE_START = new Set([..."，。；：、！？）》」』】〕〉,.;:!?)]}%‰℃°…—"]);

function tokenize(text: string): string[] {
  const tokens: string[] = [];
  let current = "";
  const flush = () => {
    if (current) {
      tokens.push(current);
      current = "";
    }
  };
  for (const ch of text) {
    if (/\s/.test(ch)) {
      flush();
      tokens.push(" ");
    } else if (WORD.test(ch) || ch === "-" || ch === "/" || ch === "." || ch === "'" || ch === "_") {
      // Keep Latin words and paths together; punctuation inside a word is fine.
      current += ch;
    } else {
      flush();
      tokens.push(ch);
    }
  }
  flush();
  return tokens;
}

function measure(ctx: MeasurableContext, text: string): number {
  return ctx.measureText(text).width;
}

/** Wrap one paragraph (no newlines) to `maxWidth`. */
function wrapParagraph(ctx: MeasurableContext, text: string, maxWidth: number): string[] {
  const lines: string[] = [];
  let line = "";
  const tokens = tokenize(text);

  const pushLine = () => {
    if (line.trim()) lines.push(line.trimEnd());
    line = "";
  };

  for (const token of tokens) {
    if (token === " ") {
      if (line && !line.endsWith(" ")) line += " ";
      continue;
    }
    let rest = token;
    while (rest) {
      const candidate = line + rest;
      if (measure(ctx, candidate) <= maxWidth) {
        line = candidate;
        break;
      }

      // Does not fit: let closing punctuation hang on the current line.
      if (NO_LINE_START.has(rest) && line) {
        line += rest;
        break;
      }

      // Retry on a fresh line first; a token that is still too wide there is
      // split character by character.
      if (line) {
        pushLine();
        continue;
      }

      let chunk = "";
      for (const ch of rest) {
        if (chunk && measure(ctx, chunk + ch) > maxWidth) break;
        chunk += ch;
      }
      if (!chunk) chunk = [...rest][0];
      lines.push(chunk);
      rest = rest.slice(chunk.length);
    }
  }
  pushLine();
  return lines;
}

/**
 * Wrap `text` to `maxWidth` using the current `ctx.font` (set it before calling
 * or pass a per-call font through `ctx`). Empty input yields an empty array.
 */
export function wrapText(ctx: MeasurableContext, text: string, maxWidth: number): string[] {
  if (!text) return [];
  if (maxWidth <= 0) return text.split("\n");
  const lines: string[] = [];
  for (const paragraph of String(text).split("\n")) {
    if (!paragraph.trim()) {
      lines.push("");
      continue;
    }
    lines.push(...wrapParagraph(ctx, paragraph, maxWidth));
  }
  return lines;
}
