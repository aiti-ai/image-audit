// Filesystem helpers: every node:fs import lives here so the rest of the
// library stays testable and the I/O surface stays in one place.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

/** True when `path` exists (file or directory). */
export function fileExists(path: string): boolean {
  return existsSync(path);
}

/** Read a text file (or a `file:` URL such as `new URL("../package.json", import.meta.url)`). */
export function readTextFile(path: string | URL): string {
  return readFileSync(path, "utf8");
}

/** Write text or binary data, creating the parent directory when needed. */
export function writeOutputFile(path: string, data: string | Buffer): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, data);
}
