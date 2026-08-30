import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Plus, Trash2 } from "lucide-react";
import {
  loadBrands,
  brandChildrenOf,
  formatBrandPath,
  BRAND_LEVEL_LABELS,
  type ProductBrand,
  type BrandTreeNode,
} from "@/lib/productMetaStorage";

export type BrandSelection = {
  brandId?: string;
  /** معرفات التفريعات بالترتيب: نوع ← موديل ← … */
  brandNodeIds: string[];
  /** اسم العلامة (توافق قديم) */
  brand?: string;
  /** مسار نصي كامل للعرض والبحث */
  brandPath?: string;
};

/** تطبيع قائمة العلامات من الحقول القديمة أو brandLinks */
export function resolveBrandLinks(p: {
  brandLinks?: BrandSelection[];
  brandId?: string;
  brandNodeIds?: string[];
  brand?: string;
  brandPath?: string;
}): BrandSelection[] {
  if (p.brandLinks && p.brandLinks.length) {
    return p.brandLinks.map((b) => ({
      brandId: b.brandId,
      brandNodeIds: b.brandNodeIds || [],
      brand: b.brand,
      brandPath: b.brandPath || b.brand,
    }));
  }
  if (p.brandId || p.brand || p.brandPath) {
    return [
      {
        brandId: p.brandId,
        brandNodeIds: p.brandNodeIds || [],
        brand: p.brand,
        brandPath: p.brandPath || p.brand,
      },
    ];
  }
  return [];
}

/** هل الصف فيه علامة مختارة فعلاً؟ */
export function isBrandLinkFilled(l: BrandSelection): boolean {
  return Boolean(l.brandId || l.brand || l.brandPath);
}

/**
 * يكتب brandLinks + الحقول الرئيسية (أول علامة مكتملة) للتوافق.
 * يحتفظ بالصفوف الفارغة أثناء التعديل حتى يظهر زر «إضافة علامة أخرى».
 * عند الحفظ مرّر pruneEmpty: true لإزالة الصفوف غير المكتملة.
 */
export function withBrandLinks<T extends object>(
  row: T,
  links: BrandSelection[],
  opts?: { pruneEmpty?: boolean }
): T & {
  brandLinks: BrandSelection[];
  brandId?: string;
  brandNodeIds?: string[];
  brand?: string;
  brandPath?: string;
} {
  const mapped = links.map((l) => ({
    brandId: l.brandId,
    brandNodeIds: l.brandNodeIds || [],
    brand: l.brand,
    brandPath: l.brandPath || l.brand,
  }));
  const cleaned = opts?.pruneEmpty ? mapped.filter(isBrandLinkFilled) : mapped;
  const primary = cleaned.find(isBrandLinkFilled) || cleaned[0];
  return {
    ...row,
    brandLinks: cleaned,
    brandId: primary?.brandId,
    brandNodeIds: primary?.brandNodeIds || [],
    brand: primary?.brandPath || primary?.brand,
    brandPath: primary?.brandPath || primary?.brand,
  };
}

type Props = {
  value: BrandSelection;
  onChange: (next: BrandSelection) => void;
  /** إن وُجدت: اقتصر على هذه العلامات (مثلاً علامات المورد) */
  allowedBrandIds?: string[];
  brands?: ProductBrand[];
  /** بدون إطار خارجي — مناسب داخل كارت موجود */
  compact?: boolean;
};

/**
 * اختيار متسلسل: علامة ← نوع ← موديل ← … حسب شجرة العلامة.
 */
export function BrandCascadeSelect({ value, onChange, allowedBrandIds, brands: brandsProp, compact }: Props) {
  const brands = brandsProp || loadBrands();
  const list =
    allowedBrandIds && allowedBrandIds.length
      ? brands.filter((b) => allowedBrandIds.includes(b.id))
      : brands;
  const effectiveList = list.length ? list : brands;

  const brand = effectiveList.find((b) => b.id === value.brandId) || brands.find((b) => b.id === value.brandId);

  const levels: { parentId: string | null; selectedId?: string; options: BrandTreeNode[]; label: string }[] = [];
  if (brand) {
    let parentId: string | null = null;
    const ids = value.brandNodeIds || [];
    // مستوى الجذر = الأنواع
    for (let i = 0; i <= ids.length; i += 1) {
      const options = brandChildrenOf(brand, parentId);
      if (!options.length && i > 0) break;
      if (!options.length && i === 0) break;
      const selectedId = ids[i];
      const sampleLevel = options[0]?.level || "type";
      levels.push({
        parentId,
        selectedId,
        options,
        label: BRAND_LEVEL_LABELS[sampleLevel] || "تفريعة",
      });
      if (!selectedId) break;
      parentId = selectedId;
    }
  }

  const applyBrand = (brandId: string | undefined) => {
    if (!brandId || brandId === "none") {
      onChange({ brandId: undefined, brandNodeIds: [], brand: undefined, brandPath: undefined });
      return;
    }
    const b = brands.find((x) => x.id === brandId);
    onChange({
      brandId,
      brandNodeIds: [],
      brand: b?.name,
      brandPath: b?.name,
    });
  };

  const applyNodeAt = (depth: number, nodeId: string | undefined) => {
    if (!brand) return;
    const prev = (value.brandNodeIds || []).slice(0, depth);
    const nextIds = nodeId && nodeId !== "none" ? [...prev, nodeId] : prev;
    onChange({
      brandId: brand.id,
      brandNodeIds: nextIds,
      brand: brand.name,
      brandPath: formatBrandPath(brand.id, nextIds, brand.name),
    });
  };

  return (
    <div
      className={
        compact
          ? "space-y-2"
          : "space-y-3 rounded-lg border border-primary/20 bg-primary/5 p-3"
      }
    >
      {!compact ? (
        <p className="text-sm font-semibold">العلامة التجارية وتفريعاتها</p>
      ) : null}
      <div className="grid sm:grid-cols-2 gap-3">
        <div>
          <Label className={compact ? "text-xs" : undefined}>العلامة</Label>
          <Select value={value.brandId || "none"} onValueChange={applyBrand}>
            <SelectTrigger>
              <SelectValue placeholder="اختر علامة…" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">—</SelectItem>
              {effectiveList.map((b) => (
                <SelectItem key={b.id} value={b.id}>
                  {b.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {levels.map((lvl, idx) => (
          <div key={`lvl-${idx}-${lvl.parentId || "root"}`}>
            <Label className={compact ? "text-xs" : undefined}>{lvl.label}</Label>
            <Select
              value={lvl.selectedId || "none"}
              onValueChange={(v) => applyNodeAt(idx, v === "none" ? undefined : v)}
            >
              <SelectTrigger>
                <SelectValue placeholder={`اختر ${lvl.label}…`} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">—</SelectItem>
                {lvl.options.map((o) => (
                  <SelectItem key={o.id} value={o.id}>
                    {o.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ))}
      </div>
      {value.brandPath ? (
        <p className="text-xs text-muted-foreground">
          المسار: <strong>{value.brandPath}</strong>
        </p>
      ) : null}
    </div>
  );
}

type MultiProps = {
  value: BrandSelection[];
  onChange: (next: BrandSelection[]) => void;
  allowedBrandIds?: string[];
  brands?: ProductBrand[];
  compact?: boolean;
  /** عنوان القسم */
  title?: string;
};

/** اختيار أكثر من علامة تجارية (لنفس المورد / للمنتج) */
export function MultiBrandCascadeSelect({
  value,
  onChange,
  allowedBrandIds,
  brands,
  compact,
  title = "العلامات التجارية (أكثر من علامة لنفس المنتج)",
}: MultiProps) {
  // صف واحد فارغ على الأقل للبدء؛ والصفوف الفارغة تُحفظ أثناء التعديل
  const rows = value.length ? value : [{ brandNodeIds: [] as string[] }];

  const updateAt = (idx: number, sel: BrandSelection) => {
    const next = [...rows];
    next[idx] = sel;
    onChange(next);
  };

  const removeAt = (idx: number) => {
    const next = rows.filter((_, i) => i !== idx);
    onChange(next.length ? next : [{ brandNodeIds: [] }]);
  };

  const addRow = () => {
    // أضف صفاً جديداً فارغاً دائماً (حتى لو القائمة كانت فارغة ظاهرياً)
    onChange([...(value.length ? value : rows), { brandNodeIds: [] as string[] }]);
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <Label className={compact ? "text-xs font-semibold" : "text-sm font-semibold"}>{title}</Label>
        <span className="text-[11px] text-muted-foreground">عدد العلامات: {rows.filter((r) => r.brandId).length}</span>
      </div>
      <p className="text-[11px] text-muted-foreground">يمكن إضافة أكثر من علامة تجارية لنفس المنتج</p>
      <div className="space-y-2">
        {rows.map((row, idx) => (
          <div key={`brand-row-${idx}`} className="rounded-md border bg-background/80 p-2 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-muted-foreground">علامة {idx + 1}</span>
              {rows.length > 1 || row.brandId ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7 text-destructive"
                  onClick={() => removeAt(idx)}
                  title="حذف العلامة"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              ) : null}
            </div>
            <BrandCascadeSelect
              compact
              brands={brands}
              allowedBrandIds={allowedBrandIds}
              value={{
                brandId: row.brandId,
                brandNodeIds: row.brandNodeIds || [],
                brand: row.brand,
                brandPath: row.brandPath,
              }}
              onChange={(sel) => updateAt(idx, sel)}
            />
          </div>
        ))}
      </div>
      <Button type="button" variant="outline" size="sm" className="gap-1 h-8" onClick={addRow}>
        <Plus className="h-3.5 w-3.5" />
        إضافة علامة أخرى
      </Button>
    </div>
  );
}
