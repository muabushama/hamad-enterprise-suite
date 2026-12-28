import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronsUpDown, Check, Plus, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

export type SearchableOption = {
  value: string;
  label: string;
  hint?: string;
};

type SearchableSelectProps = {
  options: SearchableOption[];
  value: string;
  onChange?: (value: string) => void;
  /** توافق مع Select — نفس onChange */
  onValueChange?: (value: string) => void;
  placeholder?: string;
  emptyText?: string;
  disabled?: boolean;
  className?: string;
  /** يظهر زر "إضافة سريعة" أسفل القائمة عند الضغط عليه */
  onQuickAdd?: () => void;
  quickAddLabel?: string;
  /** اختيار أكثر من قيمة — تُحفظ كسلسلة مفصولة بـ ، */
  multiple?: boolean;
  selectAllLabel?: string;
};

function parseMulti(value: string): string[] {
  return String(value || "")
    .split(/[,،|]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function joinMulti(values: string[]): string {
  return [...new Set(values.map((v) => v.trim()).filter(Boolean))].join("، ");
}

/**
 * اختيار قابل للبحث: تكتب أول حرف فتظهر الخيارات المطابقة وتختار منها.
 * لا يعتمد على Portal حتى يعمل بثبات داخل النوافذ المنبثقة (Dialog).
 */
export function SearchableSelect({
  options,
  value,
  onChange,
  onValueChange,
  placeholder = "اختر…",
  emptyText = "لا توجد نتائج",
  disabled,
  className,
  onQuickAdd,
  quickAddLabel = "إضافة جديد",
  multiple = false,
  selectAllLabel = "اختيار الكل",
}: SearchableSelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const containerRef = useRef<HTMLDivElement>(null);

  const selectedValues = useMemo(
    () => (multiple ? parseMulti(value) : value ? [value] : []),
    [multiple, value]
  );
  const selectedSet = useMemo(() => new Set(selectedValues), [selectedValues]);
  const selected = options.find((o) => o.value === value);
  const selectedOptions = options.filter((o) => selectedSet.has(o.value));

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options.slice(0, 80);
    // بحث جزئي: حرف واحد يكفي (مثال: «ص» → الصين، الصومال…)
    return options
      .filter(
        (o) =>
          o.label.toLowerCase().includes(q) ||
          (o.hint ?? "").toLowerCase().includes(q) ||
          o.value.toLowerCase().includes(q)
      )
      .slice(0, 120);
  }, [options, query]);

  const emit = (next: string) => (onChange || onValueChange)?.(next);

  const allOptionValues = options.map((o) => o.value);
  const allSelected =
    multiple &&
    allOptionValues.length > 0 &&
    allOptionValues.every((v) => selectedSet.has(v));

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    // click بدل mousedown حتى لا يُلغى ضغط الخيار قبل onClick
    document.addEventListener("click", onDocClick);
    return () => document.removeEventListener("click", onDocClick);
  }, [open]);

  const pick = (v: string) => {
    if (!multiple) {
      emit(v);
      setOpen(false);
      setQuery("");
      return;
    }
    const next = selectedSet.has(v)
      ? selectedValues.filter((x) => x !== v)
      : [...selectedValues, v];
    emit(joinMulti(next));
  };

  const toggleAll = () => {
    emit(allSelected ? "" : joinMulti(allOptionValues));
  };

  const removeOne = (v: string) => {
    emit(joinMulti(selectedValues.filter((x) => x !== v)));
  };

  const triggerLabel = multiple
    ? allSelected && selectedOptions.length
      ? "كل الموظفين"
      : selectedOptions.length === 0
        ? ""
        : selectedOptions.length === 1
          ? selectedOptions[0].label
          : `${selectedOptions.length} موظفين`
    : selected?.label;

  return (
    <div ref={containerRef} className={cn("relative", className)}>
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((o) => !o)}
        className={cn(
          "flex h-10 w-full items-center justify-between rounded-xl border border-input bg-white px-3 py-2 text-sm ring-offset-background dark:bg-background",
          "focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
        )}
      >
        <span className={cn("truncate", !triggerLabel && "text-muted-foreground")}>
          {triggerLabel || placeholder}
        </span>
        <ChevronsUpDown className="h-4 w-4 opacity-50 shrink-0" />
      </button>

      {open && (
        <div className="absolute z-50 mt-1 w-full rounded-md border border-border bg-popover shadow-md">
          <div className="flex items-center gap-2 border-b border-border/60 p-2">
            <Input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="اكتب حرفاً أو أكثر للبحث…"
              className="h-8"
            />
            {query && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-8 w-8 shrink-0"
                onClick={() => setQuery("")}
              >
                <X className="h-4 w-4" />
              </Button>
            )}
          </div>
          {multiple && options.length > 0 ? (
            <div className="border-b border-border/60 px-2 py-1">
              <button
                type="button"
                onClick={toggleAll}
                className="w-full rounded-md px-2 py-1.5 text-right text-sm font-medium text-primary hover:bg-muted"
              >
                {allSelected ? "إلغاء اختيار الكل" : selectAllLabel}
              </button>
            </div>
          ) : null}
          <ul className="max-h-56 overflow-y-auto py-1 text-sm">
            {filtered.length === 0 ? (
              <li className="px-3 py-4 text-center text-muted-foreground">{emptyText}</li>
            ) : (
              filtered.map((o) => {
                const isOn = selectedSet.has(o.value);
                return (
                <li key={o.value}>
                  <button
                    type="button"
                    onClick={() => pick(o.value)}
                    className={cn(
                      "flex w-full items-center justify-between gap-2 px-3 py-2 text-right hover:bg-muted",
                      isOn && "bg-muted/60"
                    )}
                  >
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{o.label}</span>
                      {o.hint && (
                        <span className="block truncate text-xs text-muted-foreground">{o.hint}</span>
                      )}
                    </span>
                    {isOn && <Check className="h-4 w-4 text-primary shrink-0" />}
                  </button>
                </li>
                );
              })
            )}
          </ul>
          {onQuickAdd && (
            <div className="border-t border-border/60 p-1">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="w-full justify-start gap-2 text-primary"
                onClick={() => {
                  setOpen(false);
                  onQuickAdd();
                }}
              >
                <Plus className="h-4 w-4" />
                {quickAddLabel}
              </Button>
            </div>
          )}
        </div>
      )}
      {multiple && selectedOptions.length > 1 ? (
        <div className="mt-1.5 flex flex-wrap gap-1">
          {selectedOptions.map((o) => (
            <button
              key={o.value}
              type="button"
              onClick={() => removeOne(o.value)}
              className="inline-flex items-center gap-1 rounded-full border bg-muted/60 px-2 py-0.5 text-xs"
            >
              {o.label}
              <X className="h-3 w-3 opacity-60" />
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
