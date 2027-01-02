import { markSystemDataActive } from "@/lib/systemDataBackup";
import { readBusinessRaw, writeBusinessRaw } from "@/lib/erpStore";

const KEY = "erp_promissory_notes_v1";

export type PromissoryPartyKind = "customer" | "supplier" | "customer_supplier";
export type PromissoryStatus = "issued" | "accepted" | "collected" | "partial" | "bounced" | "cancelled";

export type PromissoryNote = {
  id: string;
  number: string;
  partyKind: PromissoryPartyKind;
  partyId: string;
  partyName: string;
  amount: number;
  collectedAmount?: number;
  issueDate: string;
  dueDate: string;
  guarantor?: string;
  invoiceId?: string;
  invoiceKind?: "sales" | "purchase";
  /** جزء الفاتورة المغطى بالكمبيالة — ليس بالضرورة كامل الفاتورة */
  invoiceCoverAmount?: number;
  bankName?: string;
  bankAccount?: string;
  collectionChannel?: "office" | "bank";
  status: PromissoryStatus;
  notes?: string;
  collectedAt?: string;
};

export function noteRemaining(row: PromissoryNote): number {
  return Math.max(0, (row.amount || 0) - (row.collectedAmount || 0));
}

export function loadPromissoryNotes(): PromissoryNote[] {
  try {
    const raw = readBusinessRaw(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as PromissoryNote[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function savePromissoryNotes(rows: PromissoryNote[]) {
  if (rows.length > 0) markSystemDataActive();
  void writeBusinessRaw(KEY, JSON.stringify(rows));
}

export function nextPromissoryId(rows: PromissoryNote[]): string {
  let max = 0;
  for (const r of rows) {
    const m = /^PN-(\d+)$/i.exec(r.id);
    if (m) max = Math.max(max, parseInt(m[1], 10));
  }
  return `PN-${String(max + 1).padStart(3, "0")}`;
}
