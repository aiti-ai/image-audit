import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { validateSpec } from "../dist/spec.js";

const dir = mkdtempSync(join(tmpdir(), "image-audit-spec-"));
const image = join(dir, "in.png");
writeFileSync(image, "not really a png"); // validation only checks existence

test("requires an image", () => {
  const { errors } = validateSpec({});
  assert.equal(errors.length, 1);
  assert.match(errors[0], /image/);
});

test("reports a missing image file", () => {
  const { errors } = validateSpec({ image: join(dir, "nope.png") });
  assert.match(errors[0], /not found/);
});

test("accepts a minimal valid spec", () => {
  const { errors, warnings } = validateSpec({ image, boxes: [{ n: 1, rect: [0, 0, 10, 10] }] });
  assert.deepEqual(errors, []);
  assert.deepEqual(warnings.filter((w) => !w.includes("no matching legend")), []);
});

test("rejects inverted rects and bad badge tuples", () => {
  const { errors } = validateSpec({
    image,
    boxes: [
      { rect: [10, 10, 5, 20] },
      { n: 1, rect: [0, 0, 10, 10], badge: [1] },
    ],
  });
  assert.equal(errors.length, 2);
});

test("warns about out-of-bounds rects, checks and badges", () => {
  const { warnings } = validateSpec(
    { image, boxes: [{ n: 1, rect: [0, 0, 500, 500], badge: [400, 0] }], checks: [[300, 300]] },
    { width: 200, height: 200 },
  );
  assert.ok(warnings.some((w) => /rect is outside/.test(w)));
  assert.ok(warnings.some((w) => /badge is outside/.test(w)));
  assert.ok(warnings.some((w) => /checks\[0\] is outside/.test(w)));
});

test("warns about overlapping badges but ignores repeated boxes for one finding", () => {
  const overlapping = validateSpec({
    image,
    boxes: [
      { n: 1, rect: [0, 0, 20, 20] },
      { n: 2, rect: [2, 0, 22, 20] },
    ],
  });
  assert.ok(overlapping.warnings.some((w) => /badges 1 and 2 overlap/.test(w)));

  const repeated = validateSpec({
    image,
    boxes: [
      { n: 1, rect: [0, 0, 20, 20] },
      { n: 1, rect: [2, 0, 22, 20], dashed: true },
    ],
  });
  assert.ok(!repeated.warnings.some((w) => /overlap/.test(w)));
});

test("cross-checks legend numbers and box numbers", () => {
  const { warnings } = validateSpec({
    image,
    boxes: [{ n: 1, rect: [0, 0, 10, 10] }],
    items: [
      { n: 1, title: "ok" },
      { n: 2, title: "no box" },
    ],
  });
  assert.ok(warnings.some((w) => /items n=2 has no matching box/.test(w)));

  const { warnings: noItem } = validateSpec({ image, boxes: [{ n: 3, rect: [0, 0, 10, 10] }] });
  assert.ok(noItem.some((w) => /boxes n=3 has no matching legend item/.test(w)));
});

test("warns about duplicate legend numbers and unknown colors", () => {
  const { warnings } = validateSpec({
    image,
    boxes: [{ n: 1, rect: [0, 0, 10, 10], color: "not-a-color" }],
    items: [
      { n: 1, color: "#123456" },
      { n: 1, color: "blue" },
    ],
  });
  assert.ok(warnings.some((w) => /duplicate n=1/.test(w)));
  assert.ok(warnings.some((w) => /not a known color/.test(w)));
});

test("errors on malformed summary entries", () => {
  const { errors } = validateSpec({ image, summary: [{ color: "red" }] });
  assert.ok(errors.some((e) => /summary\[0\]\.text/.test(e)));
});
