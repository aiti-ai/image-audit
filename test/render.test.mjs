import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { renderAnnotation } from "../dist/annotate.js";

const dir = mkdtempSync(join(tmpdir(), "image-audit-render-"));
const image = join(dir, "fixture.png");
{
  const canvas = createCanvas(400, 300);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, 400, 300);
  ctx.fillStyle = "#333333";
  ctx.fillRect(50, 50, 100, 50);
  writeFileSync(image, canvas.toBuffer("image/png"));
}

const baseSpec = {
  image,
  title: "Render fixture",
  boxes: [
    { n: 1, rect: [50, 50, 150, 100], color: "red" },
    { n: 2, rect: [200, 50, 300, 100], color: "orange" },
  ],
  checks: [[300, 200]],
  items: [
    { n: 1, color: "red", title: "First", detail: "Fix this." },
    { n: 2, color: "orange", title: "Second", detail: "Verify that." },
  ],
  summary: [
    { text: "1. Fix first.", color: "red" },
    { text: "2. Then verify.", color: "orange" },
  ],
};

test("renders the full layout at the expected canvas size", async () => {
  const out = join(dir, "out.png");
  const result = await renderAnnotation({ ...baseSpec, out });
  assert.equal(result.out, out);
  assert.ok(existsSync(out));
  // width = margin 20 + image 400 + gap 24 + panel 566 + margin 20
  assert.equal(result.width, 1030);
  // taller than the image: the summary card and the legend panel fit
  assert.ok(result.height > 400, `height ${result.height}`);
  assert.equal(result.warnings.length, 0);
});

test("draws the badge in its color and the summary card background", async () => {
  const out = join(dir, "pixels.png");
  const result = await renderAnnotation({ ...baseSpec, out });
  const rendered = await loadImage(out);
  const canvas = createCanvas(rendered.width, rendered.height);
  const ctx = canvas.getContext("2d");
  ctx.drawImage(rendered, 0, 0);
  const pixel = (x, y) => [...ctx.getImageData(x, y, 1, 1).data];

  // Auto badge for rect [50, 50, …] is centered at (20+38, 78+64) = (58, 142).
  const matching = countColor(ctx, 48, 132, 21, 21, [200, 35, 35], 30);
  assert.ok(matching > 100, `badge red pixels ${matching}`);

  // Summary card starts below the image and is white, on the grey page.
  const card = pixel(30, result.height - 30);
  assert.ok(card[0] > 250 && card[1] > 250 && card[2] > 250, `summary pixel ${card}`);
});

test("keeps wrapped legend text inside the panel", async () => {
  const out = join(dir, "panel.png");
  const long =
    "This is a deliberately long detail line that should wrap well before the panel edge, and it keeps going to make the problem obvious. 这是一段很长的中文说明，用来确认换行宽度是否按图例实际可用宽度计算。";
  const result = await renderAnnotation({
    image,
    out,
    panel_width: 300,
    legend_title: "A very long legend title that must wrap onto several lines instead of running out of the panel",
    boxes: [{ n: 1, rect: [40, 40, 160, 100] }],
    items: [{ n: 1, color: "red", title: "Long detail", detail: long }],
  });
  const rendered = await loadImage(result.out);
  const canvas = createCanvas(rendered.width, rendered.height);
  const ctx = canvas.getContext("2d");
  ctx.drawImage(rendered, 0, 0);
  const panelRight = 20 + 400 + 24 + 300;
  const data = ctx.getImageData(panelRight + 1, 0, rendered.width - panelRight - 1, rendered.height).data;
  let dark = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2] < 150) dark++;
  }
  assert.equal(dark, 0, "legend text must not cross the panel border");
});

test("honors --scale without changing logical coordinates", async () => {
  const out = join(dir, "scaled.png");
  const result = await renderAnnotation({ ...baseSpec, out }, { scale: 2 });
  assert.equal(result.width, 2060);
  assert.equal(result.height, 1004);
});

test("defaults the output path from the image name", async () => {
  const spec = { ...baseSpec };
  delete spec.out;
  const result = await renderAnnotation(spec);
  assert.equal(result.out, join(dir, "fixture-annotated.png"));
  rmSync(result.out, { force: true });
});

test("throws on an invalid spec and on warnings under strict", async () => {
  await assert.rejects(renderAnnotation({ ...baseSpec, boxes: [{ rect: [10, 10, 5, 5] }] }), /invalid spec/);
  await assert.rejects(
    renderAnnotation({ ...baseSpec, boxes: [{ n: 9, rect: [0, 0, 10, 10] }] }, { strict: true }),
    /--strict/,
  );
});

test("accepts a hex color and an explicit badge position", async () => {
  const out = join(dir, "hex.png");
  const result = await renderAnnotation({
    image,
    out,
    boxes: [{ n: 5, rect: [10, 10, 60, 60], color: "#00aa55", badge: [80, 20], text: "note", text_pos: [90, 30] }],
    items: [{ n: 5, color: "#00aa55", title: "Hex", detail: "Color parsed from hex." }],
  });
  assert.ok(existsSync(result.out));
  const rendered = await loadImage(out);
  const canvas = createCanvas(rendered.width, rendered.height);
  const ctx = canvas.getContext("2d");
  ctx.drawImage(rendered, 0, 0);
  // Badge center is image (80, 20) → canvas (100, 98); count the green fill.
  const matching = countColor(ctx, 90, 88, 21, 21, [0, 170, 85], 30);
  assert.ok(matching > 100, `hex badge green pixels ${matching}`);
});

/** Count pixels within `tolerance` of `rgb` inside a rectangle. */
function countColor(ctx, x0, y0, w, h, rgb, tolerance) {
  const data = ctx.getImageData(x0, y0, w, h).data;
  let count = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i] >= rgb[0] - tolerance && data[i] <= rgb[0] + tolerance &&
        data[i + 1] >= rgb[1] - tolerance && data[i + 1] <= rgb[1] + tolerance &&
        data[i + 2] >= rgb[2] - tolerance && data[i + 2] <= rgb[2] + tolerance) count++;
  }
  return count;
}
