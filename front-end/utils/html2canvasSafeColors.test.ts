// @ts-ignore - bun:test types provided by bun runtime
import { describe, it, expect } from "bun:test";
import { containsUnsupportedColorFn, stripUnsupportedColorFns } from "./html2canvasSafeColors";

describe("html2canvasSafeColors (Fix lab/oklch PDF Export)", () => {
  it("skenario positif: mendeteksi dan membersihkan fungsi warna lab/oklch/oklab/color-mix di CSS", () => {
    const css = `.btn { color: lab(45% 20 -10); background: oklch(0.95 0.02 140); border-color: color-mix(in oklab, #000 10%, transparent); }`;
    expect(containsUnsupportedColorFn(css)).toBe(true);

    const sanitized = stripUnsupportedColorFns(css, "#111827");
    expect(containsUnsupportedColorFn(sanitized)).toBe(false);
    expect(sanitized).toContain("color: #111827");
    expect(sanitized).toContain("background: #111827");
  });

  it("skenario negatif: tidak mengubah warna hex/rgb yang sudah kompatibel dan aman untuk string kosong", () => {
    const safeCss = `.card { color: #111827; background: rgb(255, 255, 255); }`;
    expect(containsUnsupportedColorFn(safeCss)).toBe(false);
    expect(stripUnsupportedColorFns(safeCss)).toBe(safeCss);
    expect(stripUnsupportedColorFns("")).toBe("");
  });
});
