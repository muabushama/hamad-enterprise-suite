import { markSystemDataActive } from "@/lib/systemDataBackup";

const KEY = "erp_promissory_notes_v1";

export type PromissoryPartyKind = "customer" | "supplier" | "customer_supplier";
export type PromissoryStatus = "issued" | "accepted" | "collected" | "bounced" | "cancelled";

export type PromissoryNote = {
  id: string;
  number: string;
  partyKind: PromissoryPartyKind;
  partyId: string;
  partyName: string;
  amount: number;
  issueDate: string;
  dueDate: string;
  guarantor?: string;
  invoiceId?: string;
  invoiceKind?: "sales" | "purchase";
  status: PromissoryStatus;
  notes?: string;
  collectedAt?: string;
};

export function loadPromissoryNotes(): PromissoryNote[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as PromissoryNote[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function savePromissoryNotes(rows: PromissoryNote[]) {
  if (rows.length > 0) markSystemDataActive();
  localStorage.setItem(KEY, JSON.stringify(rows));
}

export function nextPromissoryId(rows: PromissoryNote[]): string {
  let max = 0;
  for (const r of rows) {
    const m = /^PN-(\d+)$/i.exec(r.id);
    if (m) max = Math.max(max, parseInt(m[1], 10));
  }
  return `PN-${String(max + 1).padStart(3, "0")}`;
}
