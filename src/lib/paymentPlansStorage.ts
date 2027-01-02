import { markSystemDataActive } from "@/lib/systemDataBackup";
import { readBusinessRaw, writeBusinessRaw } from "@/lib/erpStore";

const KEY = "erp_payment_plans_v1";

export type PaymentPlanPartyKind = "customer" | "supplier" | "customer_supplier";

export type PaymentInstallment = {
  id: string;
  dueDate: string;
  amount: number;
  paidAmount: number;
  status: "pending" | "partial" | "paid";
  paidAt?: string;
  journalRef?: string;
};

export type PaymentPlan = {
  id: string;
  partyKind: PaymentPlanPartyKind;
  partyId: string;
  partyName: string;
  invoiceId?: string;
  invoiceKind?: "sales" | "purchase";
  /** حساب مفتوح متراكم بدون ربط بفاتورة */
  openAccount?: boolean;
  totalAmount: number;
  startDate: string;
  notes?: string;
  installments: PaymentInstallment[];
};

export function loadPaymentPlans(): PaymentPlan[] {
  try {
    const raw = readBusinessRaw(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as PaymentPlan[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function savePaymentPlans(rows: PaymentPlan[]) {
  if (rows.length > 0) markSystemDataActive();
  void writeBusinessRaw(KEY, JSON.stringify(rows));
}

export function nextPaymentPlanId(rows: PaymentPlan[]): string {
  let max = 0;
  for (const r of rows) {
    const m = /^PP-(\d+)$/i.exec(r.id);
    if (m) max = Math.max(max, parseInt(m[1], 10));
  }
  return `PP-${String(max + 1).padStart(3, "0")}`;
}

export function planPaidTotal(plan: PaymentPlan): number {
  return plan.installments.reduce((s, i) => s + (i.paidAmount || 0), 0);
}

export function planRemaining(plan: PaymentPlan): number {
  return Math.max(0, plan.totalAmount - planPaidTotal(plan));
}
