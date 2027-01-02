import { isSeedDataDisabled, markSystemDataActive } from "@/lib/systemDataBackup";
import { readBusinessRaw, writeBusinessRaw } from "@/lib/erpStore";
import type {
  OptimizationResult,
  OptimizationStrategy,
  ShipmentLine,
} from "@/lib/container/engineTypes";

const PLANS_KEY = "erp_container_plans_v1";
const SHIPMENTS_KEY = "erp_container_shipments_v1";

/** شحنة تحميل — مصدرها فاتورة شراء أو مورد أو اختيار يدوي */
export type LoadingShipment = {
  id: string;
  name: string;
  createdAt: string;
  source: "purchase_invoice" | "supplier" | "category" | "manual";
  purchaseInvoiceId?: string;
  supplierId?: string;
  supplierName?: string;
  categoryPath?: string;
  notes?: string;
  lines: Array<{ productId: string; sku: string; name: string; qty: number }>;
  /** آخر خطة محفوظة */
  lastPlanId?: string;
};

/** خطة تحميل محفوظة */
export type StoredLoadingPlan = {
  id: string;
  shipmentId: string;
  shipmentName: string;
  createdAt: string;
  strategy: OptimizationStrategy;
  mode: "ai" | "manual" | "chat";
  /** عدد الحاويات قبل التحسين (تقدير أو إدخال المستخدم) */
  baselineContainers?: number;
  lines: ShipmentLine[];
  result: OptimizationResult;
  notes?: string;
};

export function loadLoadingShipments(): LoadingShipment[] {
  try {
    const raw = readBusinessRaw(SHIPMENTS_KEY);
    if (!raw) return isSeedDataDisabled() ? [] : [];
    const parsed = JSON.parse(raw) as LoadingShipment[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveLoadingShipments(rows: LoadingShipment[]) {
  if (rows.length > 0) markSystemDataActive();
  void writeBusinessRaw(SHIPMENTS_KEY, JSON.stringify(rows));
}

export function upsertLoadingShipment(row: LoadingShipment): LoadingShipment[] {
  const rows = loadLoadingShipments();
  const idx = rows.findIndex((r) => r.id === row.id);
  const next = idx >= 0 ? rows.map((r, i) => (i === idx ? row : r)) : [row, ...rows];
  saveLoadingShipments(next);
  return next;
}

export function deleteLoadingShipment(id: string): LoadingShipment[] {
  const next = loadLoadingShipments().filter((r) => r.id !== id);
  saveLoadingShipments(next);
  const plans = loadLoadingPlans().filter((p) => p.shipmentId !== id);
  saveLoadingPlans(plans);
  return next;
}

export function nextShipmentId(): string {
  const rows = loadLoadingShipments();
  return `CLS-${String(rows.length + 1).padStart(4, "0")}`;
}

export function loadLoadingPlans(): StoredLoadingPlan[] {
  try {
    const raw = readBusinessRaw(PLANS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as StoredLoadingPlan[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveLoadingPlans(rows: StoredLoadingPlan[]) {
  if (rows.length > 0) markSystemDataActive();
  // نحفظ آخر 40 خطة فقط — الخطط ثقيلة نسبياً
  void writeBusinessRaw(PLANS_KEY, JSON.stringify(rows.slice(0, 40)));
}

export function savePlan(plan: StoredLoadingPlan): StoredLoadingPlan[] {
  const rows = loadLoadingPlans();
  const idx = rows.findIndex((r) => r.id === plan.id);
  const next = idx >= 0 ? rows.map((r, i) => (i === idx ? plan : r)) : [plan, ...rows];
  saveLoadingPlans(next);

  const shipments = loadLoadingShipments();
  const target = shipments.find((s) => s.id === plan.shipmentId);
  if (target) {
    upsertLoadingShipment({ ...target, lastPlanId: plan.id });
  }
  return next;
}

export function getPlan(id: string): StoredLoadingPlan | undefined {
  return loadLoadingPlans().find((p) => p.id === id);
}

export function deletePlan(id: string): StoredLoadingPlan[] {
  const next = loadLoadingPlans().filter((p) => p.id !== id);
  saveLoadingPlans(next);
  return next;
}

export function nextPlanId(): string {
  return `PLAN-${Date.now().toString(36).toUpperCase()}`;
}

/** آخر خطة لشحنة */
export function latestPlanForShipment(shipmentId: string): StoredLoadingPlan | undefined {
  return loadLoadingPlans()
    .filter((p) => p.shipmentId === shipmentId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
}
