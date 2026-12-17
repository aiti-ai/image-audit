// Regenerates examples/sample.png: a mock product nameplate used by spec.json.
// Run from the repo root: node examples/make-sample.mjs
import { createCanvas, GlobalFonts } from "@napi-rs/canvas";
import { existsSync, writeFileSync } from "node:fs";

const fontFile = [
  process.env.IMAGE_AUDIT_FONT,
  "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc",
  "C:/Windows/Fonts/msyh.ttc",
  "/System/Library/Fonts/PingFang.ttc",
].find((p) => p && existsSync(p));
if (fontFile) GlobalFonts.registerFromPath(fontFile, "SampleSans");
const family = fontFile ? "SampleSans" : "sans-serif";

const W = 720;
const H = 420;
const canvas = createCanvas(W, H);
const ctx = canvas.getContext("2d");
ctx.fillStyle = "#ffffff";
ctx.fillRect(0, 0, W, H);
ctx.strokeStyle = "#333333";
ctx.lineWidth = 3;
ctx.strokeRect(24, 24, W - 48, H - 48);

const text = (value, x, y, size, bold = false, color = "#222222") => {
  ctx.font = `${bold ? "bold " : ""}${size}px ${family}`;
  ctx.fillStyle = color;
  ctx.textBaseline = "top";
  ctx.fillText(value, x, y);
};

text("SAMPLE PRODUCT LABEL", 48, 44, 25, true);
text("样品铭牌 / mock nameplate", 48, 76, 14, false, "#666666");
ctx.strokeStyle = "#bbbbbb";
ctx.lineWidth = 1;
ctx.beginPath();
ctx.moveTo(48, 102);
ctx.lineTo(W - 48, 102);
ctx.stroke();

text("Model:  SX-100", 48, 122, 19);
text("Input:  100-240V~  50/60Hz", 48, 152, 19);
text("Output: 12V ⎓ 2.0A", 48, 182, 19);
text("Serial: 2026-00123", 48, 212, 19);
text("Made in China", 48, 242, 19);
text("Manufacturer: Sample Industries Ltd.", 48, 272, 15, false, "#444444");
text("Battery: Li-ion 3.7V 1200mAh   Warning: do not puncture", 48, 300, 14, false, "#444444");

// A deliberately small QR-like square (the review flags it).
ctx.fillStyle = "#111111";
for (let i = 0; i < 7; i++) {
  for (let j = 0; j < 7; j++) {
    if ((i * 7 + j) % 3 !== 0) ctx.fillRect(548 + i * 8, 140 + j * 8, 8, 8);
  }
}
text("QR", 566, 200, 12, false, "#111111");

// CE-like mark and a crossed-out bin symbol placeholder.
ctx.strokeStyle = "#222222";
ctx.lineWidth = 2;
ctx.beginPath();
ctx.arc(600, 300, 26, 0, Math.PI * 2);
ctx.stroke();
text("CE", 585, 291, 16, true);

writeFileSync(new URL("./sample.png", import.meta.url), canvas.toBuffer("image/png"));
console.log("wrote examples/sample.png", W, "x", H, "font:", fontFile ?? "sans-serif");
