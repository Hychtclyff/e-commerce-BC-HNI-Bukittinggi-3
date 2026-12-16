// @ts-ignore - bun:test types provided by bun runtime
import { describe, expect, it } from "bun:test";
import { clampIndonesianPhoneInput, isValidIndonesianPhone } from "./phone";

describe("Indonesian phone validation & clamping", () => {
  it("accepts standard 10-13 digit 08xx and 628xx/+628xx numbers", () => {
    expect(isValidIndonesianPhone("0812345678")).toBe(true); // 10 digits
    expect(isValidIndonesianPhone("081234567890")).toBe(true); // 12 digits
    expect(isValidIndonesianPhone("0812345678901")).toBe(true); // 13 digits
    expect(isValidIndonesianPhone("6281234567890")).toBe(true);
    expect(isValidIndonesianPhone("+62812345678901")).toBe(true);
  });

  it("rejects too short, too long (>13 digits 08xx), or invalid prefixes", () => {
    expect(isValidIndonesianPhone("081234567")).toBe(false); // 9 digits
    expect(isValidIndonesianPhone("08123456789012")).toBe(false); // 14 digits
    expect(isValidIndonesianPhone("02112345678")).toBe(false); // non-08
    expect(isValidIndonesianPhone("08012345678")).toBe(false); // 080 invalid
  });

  it("clamps input at standard Indonesian digit limits", () => {
    expect(clampIndonesianPhoneInput("0812345678901999")).toBe("0812345678901"); // stops at 13
    expect(clampIndonesianPhoneInput("6281234567890199")).toBe("62812345678901"); // stops at 14
    expect(clampIndonesianPhoneInput("+6281234567890199")).toBe("+62812345678901"); // stops at +62 + 12
  });
});
