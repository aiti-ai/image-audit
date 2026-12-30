import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";

const root = process.cwd();
const { version } = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const skillDir = join(root, "skills", "image-audit");

function markdownFiles(dir) {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const file = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...markdownFiles(file));
    else if (entry.name.endsWith(".md")) out.push(file);
  }
  return out;
}

test("skill docs pin the npx CLI to the package version", () => {
  const npxRef = /npx\s+(?:-y\s+|--yes\s+)?@aiti-ai\/image-audit(?:@([^\s`"']+))?/g;
  let count = 0;
  for (const file of markdownFiles(skillDir)) {
    const text = readFileSync(file, "utf8");
    for (const match of text.matchAll(npxRef)) {
      count += 1;
      assert.equal(
        match[1],
        version,
        `${relative(root, file)} pins "${match[0]}" but package.json is ${version}`,
      );
    }
  }
  assert.ok(count > 0, "expected at least one pinned npx @aiti-ai/image-audit command");
});
