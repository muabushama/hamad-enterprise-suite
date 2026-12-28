import { useEffect, useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { formatClock12ar, parseFlexibleClock } from "@/lib/shiftClock";

type Props = {
  label: string;
  value: string;
  options: string[];
  onChange: (hhmm: string) => void;
};

export function ShiftBoundTimeField({ label, value, options, onChange }: Props) {
  const [typed, setTyped] = useState(value);
  useEffect(() => {
    setTyped(value);
  }, [value]);

  const applyTyped = (raw: string) => {
    setTyped(raw);
    const parsed = parseFlexibleClock(raw);
    if (parsed) onChange(parsed);
  };

  return (
    <div className="space-y-2">
      <Label>{label}</Label>
      <Select
        value={options.includes(value) ? value : "__custom__"}
        onValueChange={(v) => {
          if (v === "__custom__") return;
          onChange(v);
          setTyped(v);
        }}
      >
        <SelectTrigger>
          <SelectValue placeholder="اختيارات الشيفت" />
        </SelectTrigger>
        <SelectContent className="max-h-72">
          {options.map((t) => (
            <SelectItem key={`${label}-${t}`} value={t}>
              {formatClock12ar(t)} ({t})
            </SelectItem>
          ))}
          {!options.includes(value) && value ? (
            <SelectItem value="__custom__">{formatClock12ar(value)} — يدوي</SelectItem>
          ) : null}
        </SelectContent>
      </Select>
      <Input
        dir="ltr"
        value={typed}
        onChange={(e) => applyTyped(e.target.value)}
        onBlur={() => {
          const parsed = parseFlexibleClock(typed);
          if (parsed) {
            onChange(parsed);
            setTyped(parsed);
          }
        }}
        placeholder="1:30 PM أو 13:30"
      />
      <p className="text-[11px] text-muted-foreground">
        قائمة الشيفت أو كتابة يدوية بالساعات والدقائق
        {value ? ` — المحدد: ${formatClock12ar(value)}` : ""}
      </p>
    </div>
  );
}
