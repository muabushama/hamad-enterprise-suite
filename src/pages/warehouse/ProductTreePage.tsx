import { useEffect, useMemo, useState } from "react";
import { useLocation } from "react-router-dom";
import { PageHeader } from "@/components/PageHeader";
import { Input } from "@/components/ui/input";
import { MindMapTree, type MindMapNodeData } from "@/components/MindMapTree";
import {
  loadCategoryTree,
  findCategoryNode,
  resolveCategoryIdFromPath,
  type CategoryNode,
} from "@/lib/categoriesStorage";
import {
  loadCatalog,
  DEFAULT_CATALOG,
  CATALOG_UPDATED_EVENT,
  type CatalogProduct,
} from "@/lib/productCatalogStorage";
import { getAvailableQty } from "@/lib/stockMovementsStorage";

function productCategoryId(p: CatalogProduct, tree: CategoryNode[]): string | undefined {
  if (p.categoryId && findCategoryNode(tree, p.categoryId)) return p.categoryId;
  return resolveCategoryIdFromPath(tree, p.categoryPath);
}

function countProductsInSubtree(
  node: CategoryNode,
  products: CatalogProduct[],
  tree: CategoryNode[]
): number {
  let n = products.filter((p) => productCategoryId(p, tree) === node.id).length;
  for (const c of node.children || []) n += countProductsInSubtree(c, products, tree);
  return n;
}

function buildCategoryMind(
  node: CategoryNode,
  products: CatalogProduct[],
  tree: CategoryNode[],
  depth = 0
): MindMapNodeData {
  const here = products.filter((p) => productCategoryId(p, tree) === node.id);
  const childCats = (node.children || []).map((c) => buildCategoryMind(c, products, tree, depth + 1));
  const productNodes: MindMapNodeData[] = here.map((p) => {
    const sku = p.warehouseSku || p.sku || p.id;
    const qty = getAvailableQty(sku) || (p.sku ? getAvailableQty(p.sku) : 0);
    return {
      id: `p-${p.id}`,
      title: p.nameAr,
      subtitle: [sku, p.brandPath || p.brand].filter(Boolean).join(" · "),
      badge: qty,
      tone: "product" as const,
      href: `/products/${p.id}/edit`,
    };
  });

  const tone =
    depth === 0 ? ("category" as const) : depth === 1 ? ("subcategory" as const) : ("branch" as const);
  const productCount = countProductsInSubtree(node, products, tree);

  return {
    id: node.id,
    title: node.name,
    subtitle: node.code
      ? `كود: ${node.code} · ${productCount} منتج`
      : depth === 0
        ? `تصنيف رئيسي · ${productCount} منتج`
        : `تصنيف فرعي · ${productCount} منتج`,
    badge: productCount || undefined,
    tone,
    defaultExpanded: true,
    children: [...childCats, ...productNodes],
  };
}

export default function ProductTreePage() {
  const location = useLocation();
  const [q, setQ] = useState("");
  const [tick, setTick] = useState(0);

  useEffect(() => {
    setTick((t) => t + 1);
  }, [location.key, location.pathname]);

  useEffect(() => {
    const refresh = () => setTick((t) => t + 1);
    window.addEventListener(CATALOG_UPDATED_EVENT, refresh);
    window.addEventListener("storage", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      window.removeEventListener(CATALOG_UPDATED_EVENT, refresh);
      window.removeEventListener("storage", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, []);

  const tree = useMemo(() => {
    void tick;
    return loadCategoryTree();
  }, [tick]);

  const products = useMemo(() => {
    void tick;
    const all = loadCatalog(DEFAULT_CATALOG);
    const term = q.trim().toLowerCase();
    if (!term) return all;
    return all.filter(
      (p) =>
        p.nameAr.toLowerCase().includes(term) ||
        (p.sku || "").toLowerCase().includes(term) ||
        (p.warehouseSku || "").toLowerCase().includes(term) ||
        (p.brandPath || p.brand || "").toLowerCase().includes(term) ||
        (p.categoryPath || "").toLowerCase().includes(term)
    );
  }, [q, tick]);

  const roots: MindMapNodeData[] = useMemo(() => {
    const uncat = products.filter((p) => !productCategoryId(p, tree));
    const catRoots = tree.map((n) => buildCategoryMind(n, products, tree));
    if (uncat.length) {
      catRoots.push({
        id: "__uncat",
        title: "بدون تصنيف",
        subtitle: `${uncat.length} منتج غير مربوط بتصنيف`,
        badge: uncat.length,
        tone: "leaf",
        defaultExpanded: true,
        children: uncat.map((p) => {
          const sku = p.warehouseSku || p.sku || p.id;
          return {
            id: `p-${p.id}`,
            title: p.nameAr,
            subtitle: [sku, p.brandPath || p.brand].filter(Boolean).join(" · "),
            badge: getAvailableQty(sku),
            tone: "product" as const,
            href: `/products/${p.id}/edit`,
          };
        }),
      });
    }
    return catRoots;
  }, [tree, products]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="شجرة المنتجات"
        subtitle={`خريطة التصنيفات والمنتجات — ${products.length} منتج في الكتالوج`}
      />
      <Input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="بحث باسم المنتج أو الكود أو العلامة…"
        className="max-w-md"
      />
      <MindMapTree
        roots={roots}
        emptyMessage="لا توجد منتجات أو تصنيفات — أضف منتجًا أو صنفًا أولًا"
        minHeight="68vh"
      />
    </div>
  );
}
