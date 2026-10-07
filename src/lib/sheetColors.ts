export type SheetColorClass = "red" | "yellow" | "";

/** نفس التصنيف في supabase/functions/google-payroll — الأحمر حوالين 0° والأصفر 40°–70° */
export function sheetColorClass(hex?: string | null): SheetColorClass {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(String(hex || "").trim());
  if (!m) return "";
  const [r, g, b] = [m[1], m[2], m[3]].map((h) => parseInt(h, 16) / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  if (max <= 0 || delta <= 0) return "";
  const sat = delta / max;
  let hue = 0;
  if (max === r) hue = 60 * (((g - b) / delta) % 6);
  else if (max === g) hue = 60 * ((b - r) / delta + 2);
  else hue = 60 * ((r - g) / delta + 4);
  if (hue < 0) hue += 360;
  if (sat < 0.15) return "";
  if ((hue >= 345 || hue <= 15) && max >= 0.4) return "red";
  if (hue >= 40 && hue <= 70 && max >= 0.6) return "yellow";
  return "";
}

export function isRedSheetColor(hex?: string | null) {
  return sheetColorClass(hex) === "red";
}

export function isYellowSheetColor(hex?: string | null) {
  return sheetColorClass(hex) === "yellow";
}
