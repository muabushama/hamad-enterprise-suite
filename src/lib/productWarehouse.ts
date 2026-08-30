import { loadInventory, DEFAULT_INVENTORY } from "@/lib/inventoryStorage";
import { loadCatalog, DEFAULT_CATALOG } from "@/lib/productCatalogStorage";
import { isUnplacedLocation } from "@/lib/placementLocation";

const PLACEHOLDER = new Set(["", "شرطة", "غير محدد", "—"]);

function isRealWarehouse(name?: string): name is string {
  const t = (name || "").trim();
  return Boolean(t) && !PLACEHOLDER.has(t);
}

/** اسم المخزن اللي المنتج متخزن فيه فعلياً (أعلى كمية) */
export function resolveProductWarehouseName(opts: {
  sku?: string;
  productId?: string;
}): string {
  const sku = (opts.sku || "").trim();
  const productId = (opts.productId || "").trim();
  if (!sku && !productId) return "";

  try {
    const rows = loadInventory(DEFAULT_INVENTORY).filter((r) => {
      const code = (r.productCode || r.id || "").trim();
      if ((Number(r.qty) || 0) <= 0) return false;
      if (sku && (code === sku || r.id === sku)) return true;
      if (productId && (code === productId || r.id === productId)) return true;
      return false;
    });
    const placed = rows.filter((r) => !isUnplacedLocation(r.bayName, r.shelfName) && isRealWarehouse(r.warehouseName));
    const pool = placed.length ? placed : rows.filter((r) => isRealWarehouse(r.warehouseName));
    if (pool.length) {
      const byWh = new Map<string, number>();
      for (const r of pool) {
        byWh.set(r.warehouseName, (byWh.get(r.warehouseName) || 0) + (Number(r.qty) || 0));
      }
      return [...byWh.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || "";
    }
  } catch {
    /* ignore */
  }

  try {
    const cat = loadCatalog(DEFAULT_CATALOG).find(
      (p) =>
        (productId && p.id === productId) ||
        (sku && (p.warehouseSku === sku || p.sku === sku || p.id === sku))
    );
    if (!cat) return "";
    const stock = cat.stockByWarehouse || {};
    const best = Object.entries(stock)
      .filter(([name, s]) => isRealWarehouse(name) && (s.qty || 0) > 0)
      .sort((a, b) => (b[1].qty || 0) - (a[1].qty || 0))[0];
    if (best) return best[0];
    const fromBranch = cat.branchStocks?.find((s) => isRealWarehouse(s.warehouseName) && (s.qty || 0) > 0);
    if (fromBranch?.warehouseName) return fromBranch.warehouseName;
  } catch {
    /* ignore */
  }

  return "";
}
