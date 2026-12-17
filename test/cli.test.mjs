import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createCanvas } from "@napi-rs/canvas";

const dir = mkdtempSync(join(tmpdir(), "image-audit-cli-"));
const cli = join(process.cwd(), "dist", "cli.js");
const image = join(dir, "in.png");
{
  const canvas = createCanvas(240, 180);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, 240, 180);
  ctx.fillStyle = "#222";
  ctx.fillRect(20, 20, 100, 40);
  writeFileSync(image, canvas.toBuffer("image/png"));
}

function run(args) {
  return execFileSync(process.execPath, [cli, ...args], { encoding: "utf8" });
}

function runFail(args) {
  try {
    run(args);
    assert.fail("expected the CLI to fail");
  } catch (error) {
    return { status: error.status, stdout: error.stdout ?? "", stderr: error.stderr ?? "" };
  }
}

test("--version prints the package version", () => {
  assert.match(run(["--version"]).trim(), /^\d+\.\d+\.\d+/);
});

test("inspect returns size and row bands as JSON", () => {
  const result = JSON.parse(run(["inspect", image, "--axis", "rows", "--step", "4", "--json"]));
  assert.equal(result.width, 240);
  assert.equal(result.height, 180);
  assert.ok(Array.isArray(result.rows));
  assert.ok(result.rows.some((band) => band.start <= 20 && band.end >= 56));
});

test("crop writes a zoomed region", () => {
  const out = join(dir, "zoom.png");
  const result = JSON.parse(run(["crop", image, "--rect", "20,20,100,40", "--scale", "2", "--out", out, "--json"]));
  assert.equal(result.width, 200);
  assert.equal(result.height, 80);
  assert.ok(existsSync(out));
});

test("annotate rejects an unknown --format", () => {
  const spec = join(dir, "fmt.json");
  writeFileSync(spec, JSON.stringify({ image, boxes: [{ n: 1, rect: [10, 10, 30, 30] }] }));
  const { status, stderr } = runFail(["annotate", spec, "--format", "gif"]);
  assert.equal(status, 1);
  assert.match(stderr, /--format/);
});

test("validate flags an image that exists but cannot be decoded", () => {
  const bogus = join(dir, "bogus.png");
  writeFileSync(bogus, "not an image");
  const spec = join(dir, "bogus.json");
  writeFileSync(spec, JSON.stringify({ image: bogus }));
  const { status, stdout } = runFail(["validate", spec]);
  assert.equal(status, 2);
  assert.match(stdout, /could not be decoded/);
});

test("crop follows the output extension", () => {
  const out = join(dir, "crop.jpg");
  run(["crop", image, "--rect", "20,20,100,40", "--out", out]);
  assert.deepEqual([...readFileSync(out).subarray(0, 2)], [0xff, 0xd8]);
});

test("validate exits 2 on errors", () => {
  const bad = join(dir, "bad.json");
  writeFileSync(bad, JSON.stringify({ image, boxes: [{ rect: [10, 10, 5, 5] }] }));
  const { status, stdout } = runFail(["validate", bad]);
  assert.equal(status, 2);
  assert.match(stdout, /ERROR/);
});

test("annotate --strict exits 2 on warnings", () => {
  const warn = join(dir, "warn.json");
  writeFileSync(warn, JSON.stringify({ image, out: join(dir, "warn.png"), boxes: [{ n: 3, rect: [0, 0, 10, 10] }] }));
  const { status } = runFail(["annotate", warn, "--strict"]);
  assert.equal(status, 2);
});

test("annotate resolves relative paths against the spec file", () => {
  const spec = join(dir, "relative.json");
  writeFileSync(spec, JSON.stringify({ image: "./in.png", out: "./relative-out.png", boxes: [{ n: 1, rect: [10, 10, 30, 30] }] }));
  const result = JSON.parse(run(["annotate", spec, "--json"]));
  assert.equal(result.out, join(dir, "relative-out.png"));
  assert.ok(existsSync(result.out));
});

test("init writes a template spec", () => {
  const out = join(dir, "template.json");
  run(["init", "--out", out]);
  const parsed = JSON.parse(readFileSync(out, "utf8"));
  assert.ok(Array.isArray(parsed.boxes));
  assert.ok(Array.isArray(parsed.items));
});
