import { describe, expect, it } from "vitest";
import { boxCbm } from "@/lib/productCatalogStorage";
import {
  cmToMm,
  formatCmInput,
  mmToCm,
  parseCmInputToMm,
  parsePlainNumber,
} from "@/lib/container/units";

describe("shipping dimensions cm ↔ mm", () => {
  it("converts centimeters to millimeters for the packing engine", () => {
    expect(cmToMm(30)).toBe(300);
    expect(cmToMm(30.5)).toBe(305);
    expect(mmToCm(300)).toBe(30);
  });

  it("parses carton fields in cm including Arabic digits and decimals", () => {
    expect(parseCmInputToMm("30")).toBe(300);
    expect(parseCmInputToMm("30.5")).toBe(305);
    expect(parseCmInputToMm("٣٠٫٥")).toBe(305);
    expect(parseCmInputToMm("")).toBeUndefined();
    expect(parseCmInputToMm(".")).toBeUndefined();
  });

  it("shows stored mm values back as compact cm text", () => {
    expect(formatCmInput(300)).toBe("30");
    expect(formatCmInput(305)).toBe("30.5");
    expect(formatCmInput(undefined)).toBe("");
  });

  it("computes CBM from cm-entered boxes the same as mm internally", () => {
    const lengthMm = parseCmInputToMm("40")!;
    const widthMm = parseCmInputToMm("30")!;
    const heightMm = parseCmInputToMm("20")!;
    expect(boxCbm({ lengthMm, widthMm, heightMm })).toBeCloseTo(0.024, 6);
  });

  it("parses weight/qty drafts without forcing integers", () => {
    expect(parsePlainNumber("1.5")).toBe(1.5);
    expect(parsePlainNumber("")).toBeUndefined();
  });
});
