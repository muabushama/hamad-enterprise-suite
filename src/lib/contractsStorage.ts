import { isSeedDataDisabled, markSystemDataActive } from "@/lib/systemDataBackup";
import { readBusinessRaw, writeBusinessRaw } from "@/lib/erpStore";

const KEY = "erp_contracts_v1";

export type ContractType =
  | "customer_preliminary"
  | "customer_final"
  | "quotation"
  | "employee"
  | "supplier"
  | "contractor";

export type ContractStatus = "draft" | "approved" | "signing" | "completed";

export type ContractSignature = {
  party: string;
  signedAt: string;
  role: string;
};

export type Contract = {
  id: string;
  type: ContractType;
  title: string;
  partyName: string;
  firstParty: string;
  clauses: string;
  status: ContractStatus;
  createdAt: string;
  signatures: ContractSignature[];
  linkedRef: string;
};

const SEED: Contract[] = [
  {
    id: "CTR-001",
    type: "customer_preliminary",
    title: "عقد عميل مبدئي - شركة النور",
    partyName: "شركة النور",
    firstParty: "شركة حمد للتجارة",
    clauses: "شروط التوريد والسداد خلال 30 يوماً",
    status: "draft",
    createdAt: "2026-04-01",
    signatures: [],
    linkedRef: "CUST-001",
  },
];

export const CONTRACT_TYPE_LABELS: Record<ContractType, string> = {
  customer_preliminary: "عقد عميل مبدئي",
  customer_final: "عقد عميل نهائي",
  quotation: "عقد عرض سعر",
  employee: "عقد موظف",
  supplier: "عقد مورد",
  contractor: "عقد مقاول",
};

export const CONTRACT_STATUS_LABELS: Record<ContractStatus, string> = {
  draft: "مسودة",
  approved: "معتمد",
  signing: "قيد التوقيع",
  completed: "مكتمل",
};

export function loadContracts(): Contract[] {
  try {
    const raw = readBusinessRaw(KEY);
    if (!raw) {
      if (isSeedDataDisabled()) return [];
      saveContracts(SEED);
      return SEED;
    }
    const parsed = JSON.parse(raw) as Contract[];
    return Array.isArray(parsed) ? parsed : isSeedDataDisabled() ? [] : SEED;
  } catch {
    return isSeedDataDisabled() ? [] : SEED;
  }
}

export function saveContracts(rows: Contract[]) {
  if (rows.length > 0) markSystemDataActive();
  void writeBusinessRaw(KEY, JSON.stringify(rows));
}

export function nextContractId(rows: Contract[]): string {
  const max = rows.reduce((m, r) => Math.max(m, Number(r.id.replace(/[^\d]/g, "")) || 0), 0);
  return `CTR-${String(max + 1).padStart(3, "0")}`;
}

export function allSignaturesDone(c: Contract, requiredCount = 2): boolean {
  return c.signatures.length >= requiredCount;
}
