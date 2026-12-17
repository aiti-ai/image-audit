import test from "node:test";
import assert from "node:assert/strict";
import { wrapText } from "../dist/text.js";

/** Fake measurable context: every character is `w` wide, fonts ignored. */
function fakeCtx(w = 10) {
  return { font: "", measureText: (text) => ({ width: [...text].length * w }) };
}

test("wraps latin words without splitting them", () => {
  assert.deepEqual(wrapText(fakeCtx(), "hello world", 60), ["hello", "world"]);
});

test("splits a word that is wider than the line", () => {
  assert.deepEqual(wrapText(fakeCtx(), "abcdefghij", 40), ["abcd", "efgh", "ij"]);
});

test("splits an over-wide word after wrapping a short one", () => {
  // 5px per char, 40px line: "ab" then a 50px word
  assert.deepEqual(wrapText(fakeCtx(5), "ab abcdefghij", 40), ["ab", "abcdefgh", "ij"]);
});

test("breaks CJK between characters", () => {
  assert.deepEqual(wrapText(fakeCtx(), "这是一个测试", 30), ["这是一", "个测试"]);
});

test("keeps closing punctuation off the start of a line", () => {
  assert.deepEqual(wrapText(fakeCtx(), "你好，世界", 20), ["你好，", "世界"]);
});

test("preserves explicit newlines and empty lines", () => {
  assert.deepEqual(wrapText(fakeCtx(), "a\n\nb", 100), ["a", "", "b"]);
});

test("returns [] for empty text and splits only on newlines for zero width", () => {
  assert.deepEqual(wrapText(fakeCtx(), "", 100), []);
  assert.deepEqual(wrapText(fakeCtx(), "a\nb", 0), ["a", "b"]);
});

test("collapses whitespace runs", () => {
  assert.deepEqual(wrapText(fakeCtx(), "a   b", 100), ["a b"]);
});
