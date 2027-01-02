import { isSeedDataDisabled, markSystemDataActive } from "@/lib/systemDataBackup";
import { readBusinessRaw, writeBusinessRaw } from "@/lib/erpStore";

const KEY = "erp_legal_cases_v2";

export type LegalProcedure = {
  id: string;
  date: string;
  type: string;
  description: string;
  responsible: string;
};

export type LegalDocument = {
  id: string;
  name: string;
  category: string;
  uploadedAt: string;
  note: string;
};

export type LegalCase = {
  id: string;
  caseNumber: string;
  title: string;
  partyName: string;
  caseType: string;
  filingDate: string;
  status: string;
  description: string;
  importantDates: string;
  courtOrJudge: string;
  lawyer: string;
  amount: number;
  nextSession: string;
  procedures: LegalProcedure[];
  documents: LegalDocument[];
  legalNotes: string;
};

const SEED: LegalCase[] = [
  {
    id: "CASE-001",
    caseNumber: "2026/145",
    title: "قضية تعويض شحنة تالفة",
    partyName: "شركة الشحن الدولية",
    caseType: "تجاري",
    filingDate: "2026-02-10",
    status: "active",
    description: "تلف 20 وحدة أثناء الشحن",
    importantDates: "جلسة 2026-05-15",
    courtOrJudge: "محكمة القاهرة الاقتصادية",
    lawyer: "أ/ محمد عبدالرحمن",
    amount: 250000,
    nextSession: "2026-05-15",
    procedures: [
      { id: "P1", date: "2026-03-01", type: "جلسة", description: "أول جلسة مرافعة", responsible: "أ/ محمد" },
    ],
    documents: [{ id: "D1", name: "عقد الشحن.pdf", category: "مستندات المدعي", uploadedAt: "2026-02-11", note: "" }],
    legalNotes: "",
  },
];

export function loadLegalCases(): LegalCase[] {
  try {
    const raw = readBusinessRaw(KEY);
    if (!raw) {
      if (isSeedDataDisabled()) return [];
      saveLegalCases(SEED);
      return SEED;
    }
    const parsed = JSON.parse(raw) as LegalCase[];
    return Array.isArray(parsed) ? parsed : isSeedDataDisabled() ? [] : SEED;
  } catch {
    return isSeedDataDisabled() ? [] : SEED;
  }
}

export function saveLegalCases(rows: LegalCase[]) {
  if (rows.length > 0) markSystemDataActive();
  void writeBusinessRaw(KEY, JSON.stringify(rows));
}

export function nextLegalCaseId(rows: LegalCase[]): string {
  const max = rows.reduce((m, r) => Math.max(m, Number(r.id.replace(/[^\d]/g, "")) || 0), 0);
  return `CASE-${String(max + 1).padStart(3, "0")}`;
}
