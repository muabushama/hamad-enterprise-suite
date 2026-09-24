import { useEffect, useRef, useState } from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

const SPINNERLESS =
  "[appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none";

function sanitizeQty(raw: string) {
  return raw.replace(/[^\d.,]/g, "");
}

function parseQty(raw: string): number | null {
  const cleaned = sanitizeQty(raw).replace(",", ".");
  if (cleaned === "" || cleaned === ".") return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

/** كمية بدون أسهم: تمسح وتكتب الرقم بحرية */
export function QtyInput({
  value,
  onChange,
  className,
  min = 0,
}: {
  value: number;
  onChange: (n: number) => void;
  className?: string;
  min?: number;
}) {
  const [text, setText] = useState(() => (value == null || Number.isNaN(value) ? "" : String(value)));
  const focused = useRef(false);

  useEffect(() => {
    if (focused.current) return;
    setText(value == null || Number.isNaN(value) ? "" : String(value));
  }, [value]);

  return (
    <Input
      type="text"
      inputMode="decimal"
      autoComplete="off"
      value={text}
      className={cn(SPINNERLESS, className)}
      onFocus={() => {
        focused.current = true;
      }}
      onChange={(e) => {
        const raw = sanitizeQty(e.target.value);
        setText(raw);
        if (raw === "" || raw === "." || raw.endsWith(".") || raw.endsWith(",")) return;
        const n = parseQty(raw);
        if (n != null && n >= min) onChange(n);
      }}
      onBlur={() => {
        focused.current = false;
        const n = parseQty(text);
        const next = n != null ? Math.max(min, n) : min;
        setText(String(next));
        onChange(next);
      }}
    />
  );
}
