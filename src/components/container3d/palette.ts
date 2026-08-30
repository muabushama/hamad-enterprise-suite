/** ألوان ثابتة لكل منتج حتى لا تتغير بين إعادة الرسم */
const PALETTE = [
  "#2563eb",
  "#16a34a",
  "#f59e0b",
  "#dc2626",
  "#7c3aed",
  "#0891b2",
  "#db2777",
  "#65a30d",
  "#ea580c",
  "#4f46e5",
  "#0d9488",
  "#b45309",
  "#be123c",
  "#4338ca",
  "#15803d",
  "#a21caf",
];

export function productColor(productId: string, explicit?: string): string {
  if (explicit && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(explicit)) return explicit;
  let hash = 0;
  for (let i = 0; i < productId.length; i++) {
    hash = (hash * 31 + productId.charCodeAt(i)) >>> 0;
  }
  return PALETTE[hash % PALETTE.length];
}

export const STATUS_COLOR = {
  valid: "#16a34a",
  warning: "#f59e0b",
  invalid: "#dc2626",
} as const;

/** أخضر → أصفر → أحمر حسب نسبة الحرارة */
export function heatColor(ratio: number): string {
  const r = Math.max(0, Math.min(1, ratio));
  if (r < 0.5) {
    const t = r / 0.5;
    return rgb(22 + t * (245 - 22), 163 + t * (158 - 163), 74 + t * (11 - 74));
  }
  const t = (r - 0.5) / 0.5;
  return rgb(245 + t * (220 - 245), 158 + t * (38 - 158), 11 + t * (38 - 11));
}

function rgb(r: number, g: number, b: number): string {
  const c = (v: number) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0");
  return `#${c(r)}${c(g)}${c(b)}`;
}
