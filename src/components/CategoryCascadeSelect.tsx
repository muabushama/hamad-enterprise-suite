import { useEffect, useMemo, useState } from "react";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Link } from "react-router-dom";
import {
  loadCategoryTree,
  getCategoryIdChain,
  getCategoryChildren,
  categoryLevelLabel,
  categoryPathFromId,
  findCategoryNode,
  type CategoryNode,
} from "@/lib/categoriesStorage";

type Props = {
  value?: string;
  onChange: (payload: {
    categoryId?: string;
    categoryPath?: string;
    subCategory?: string;
    subCategory2?: string;
  }) => void;
  /** عنوان القسم — افتراضي للصنف/التصنيف */
  title?: string;
  /** وصف مختصر تحت العنوان */
  hint?: string;
  compact?: boolean;
  /** إخفاء العنوان / التلميح / رابط إدارة الشجرة */
  minimal?: boolean;
};

/**
 * اختيار متدرج من شجرة الأصناف:
 * رئيسي → فرعي → فرعي 2 → … حسب عمق الشجرة وعدد الأبناء في كل مستوى.
 */
export function CategoryCascadeSelect({
  value,
  onChange,
  title = "الصنف / التصنيف (متدرج)",
  hint = "اختار الرئيسي، يظهر الفرعي تحته فقط، وهكذا حسب عدد الفروع في كل مستوى.",
  compact,
  minimal,
}: Props) {
  const [tree, setTree] = useState(() => loadCategoryTree());
  useEffect(() => {
    const reload = () => setTree(loadCategoryTree());
    reload();
    window.addEventListener("erp-cloud-data-updated", reload);
    window.addEventListener("storage", reload);
    return () => {
      window.removeEventListener("erp-cloud-data-updated", reload);
      window.removeEventListener("storage", reload);
    };
  }, []);
  const selectedChain = useMemo(
    () => (value ? getCategoryIdChain(tree, value) : []),
    [tree, value]
  );

  /** عدد القوائم الظاهرة = طول السلسلة + 1 إن كان للعقدة الأخيرة أبناء */
  const levelCount = useMemo(() => {
    if (!selectedChain.length) return 1;
    const lastId = selectedChain[selectedChain.length - 1];
    const last = findCategoryNode(tree, lastId);
    return selectedChain.length + (last && last.children.length > 0 ? 1 : 0);
  }, [selectedChain, tree]);

  const optionsAtLevel = (level: number): CategoryNode[] => {
    if (level === 0) return getCategoryChildren(tree, null);
    const parentId = selectedChain[level - 1];
    if (!parentId) return [];
    return getCategoryChildren(tree, parentId);
  };

  const pickAtLevel = (level: number, id: string) => {
    if (id === "none") {
      if (level === 0) {
        onChange({
          categoryId: undefined,
          categoryPath: undefined,
          subCategory: undefined,
          subCategory2: undefined,
        });
        return;
      }
      // إلغاء من هذا المستوى فما بعده → اختر الأب
      const parentId = selectedChain[level - 1];
      applyId(parentId);
      return;
    }
    applyId(id);
  };

  const applyId = (id: string) => {
    const chain = getCategoryIdChain(tree, id);
    const names = chain
      .map((cid) => findCategoryNode(tree, cid)?.name)
      .filter(Boolean) as string[];
    onChange({
      categoryId: id,
      categoryPath: categoryPathFromId(tree, id) || names.join(" ← "),
      subCategory: names[1],
      subCategory2: names[2],
    });
  };

  if (!tree.length) {
    return (
      <div className="rounded-lg border border-dashed p-3 text-sm text-muted-foreground space-y-2">
        <p>لا توجد أصناف في الشجرة بعد.</p>
        <Button variant="outline" size="sm" asChild>
          <Link to="/products/categories">إدارة شجرة الأصناف</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className={compact || minimal ? "space-y-1" : "space-y-3"}>
      {!minimal ? (
        <>
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <Label className={compact ? "text-sm font-semibold" : "text-base"}>{title}</Label>
            <Link to="/products/categories" className="text-xs text-primary underline">
              إدارة الشجرة
            </Link>
          </div>
          {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
        </>
      ) : null}
      <div className={minimal ? "flex flex-wrap items-end gap-1" : "grid sm:grid-cols-2 gap-3"}>
        {Array.from({ length: levelCount }, (_, level) => {
          const options = optionsAtLevel(level);
          if (level > 0 && options.length === 0) return null;
          const selected = selectedChain[level] ?? "";
          const selectedName =
            (selected && options.find((n) => n.id === selected)?.name) ||
            `اختر ${categoryLevelLabel(level)}`;
          const fitPx = Math.min(
            220,
            Math.max(64, selectedName.length * 8 + 32)
          );
          return (
            <div key={`cat-level-${level}`} className={minimal ? "w-max" : undefined}>
              {!minimal ? <Label>{categoryLevelLabel(level)}</Label> : null}
              <Select
                value={selected || "none"}
                onValueChange={(v) => pickAtLevel(level, v)}
              >
                <SelectTrigger
                  className={
                    minimal
                      ? "h-6 min-h-6 w-max gap-1 px-1.5 py-0 text-[10px] leading-none [&>span]:line-clamp-1 [&_svg]:h-3 [&_svg]:w-3"
                      : undefined
                  }
                  style={minimal ? { width: fitPx, minWidth: fitPx } : undefined}
                >
                  <SelectValue placeholder={`اختر ${categoryLevelLabel(level)}`} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">—</SelectItem>
                  {options.map((n) => (
                    <SelectItem key={n.id} value={n.id}>
                      {n.name}
                      {n.code ? ` — ${n.code}` : ""}
                      {n.children.length > 0 ? ` (${n.children.length})` : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          );
        })}
      </div>
      {!minimal && value ? (
        <p className="text-xs text-muted-foreground">
          المسار:{" "}
          <span className="text-foreground font-medium">
            {categoryPathFromId(tree, value)}
          </span>
        </p>
      ) : null}
    </div>
  );
}
