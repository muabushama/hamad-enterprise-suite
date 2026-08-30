import { useMemo } from "react";
import { SearchableSelect } from "@/components/SearchableSelect";
import {
  ensureWorldCountriesPersisted,
  originCountrySelectOptions,
} from "@/lib/originCountriesStorage";

type Props = {
  value?: string;
  onChange: (value: string | undefined) => void;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  /** إظهار خيار «بدون تحديد» — افتراضي true */
  allowEmpty?: boolean;
};

/**
 * اختيار بلد المنشأ من كل الدول مع بحث فوري (عربي / كود ISO).
 * مثال: كتابة «ص» تظهر الصين، الصومال، …
 */
export function OriginCountrySelect({
  value,
  onChange,
  placeholder = "ابحث عن بلد المنشأ…",
  disabled,
  className,
  allowEmpty = true,
}: Props) {
  const options = useMemo(() => {
    ensureWorldCountriesPersisted();
    const base = originCountrySelectOptions(allowEmpty);
    const v = (value || "").trim();
    if (v && !base.some((o) => o.value === v)) {
      return [{ value: v, label: v, hint: "قيمة سابقة" }, ...base];
    }
    return base;
  }, [value, allowEmpty]);

  return (
    <SearchableSelect
      className={className}
      disabled={disabled}
      options={options}
      value={value || ""}
      onChange={(v) => onChange(v?.trim() ? v : undefined)}
      placeholder={placeholder}
      emptyText="لا يوجد بلد مطابق — جرّب حرفاً آخر"
    />
  );
}
