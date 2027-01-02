import { readBusinessRaw, writeBusinessRaw } from "@/lib/erpStore";
const KEY = "erp_customer_suppliers_v1";

function patch(id: string, field: "walletBalanceCustomer" | "walletBalanceSupplier", delta: number): number | null {
  try {
    const raw = readBusinessRaw(KEY);
    if (!raw) return null;
    const rows = JSON.parse(raw) as Array<Record<string, unknown>>;
    if (!Array.isArray(rows) || !rows.some((r) => r.id === id)) return null;
    let nextWallet = 0;
    const next = rows.map((r) => {
      if (r.id !== id) return r;
      nextWallet = Math.max(0, Math.round((Number(r[field]) || 0) + delta));
      return { ...r, [field]: nextWallet };
    });
    void writeBusinessRaw(KEY, JSON.stringify(next));
    return nextWallet;
  } catch {
    return null;
  }
}

/** فائض تحصيل لكيان «عميل مورد» — من غير ما يضيع لو الـ id مش في قائمة العملاء */
export function adjustHybridCustomerWallet(id: string, delta: number): number | null {
  return patch(id, "walletBalanceCustomer", delta);
}

export function adjustHybridSupplierWallet(id: string, delta: number): number | null {
  return patch(id, "walletBalanceSupplier", delta);
}
