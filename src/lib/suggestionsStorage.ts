import { isSeedDataDisabled, markSystemDataActive } from "@/lib/systemDataBackup";
import { readBusinessRaw, writeBusinessRaw } from "@/lib/erpStore";

const KEY = "erp_suggestions_v1";

export type SuggestionStatus = "pending" | "accepted" | "rejected";

export type Suggestion = {
  id: string;
  title: string;
  submitterType: "customer" | "employee";
  submitterName: string;
  content: string;
  category: string;
  createdAt: string;
  status: SuggestionStatus;
  reviewerNotes: string;
  rejectionReason: string;
};

const SEED: Suggestion[] = [
  {
    id: "SUG-001",
    title: "تحسين وقت التسليم",
    submitterType: "customer",
    submitterName: "مؤسسة الأمل",
    content: "اقتراح بفتح نقطة تسليم صباحية",
    category: "تحسين خدمة",
    createdAt: "2026-04-01",
    status: "pending",
    reviewerNotes: "",
    rejectionReason: "",
  },
];

export function loadSuggestions(): Suggestion[] {
  try {
    const raw = readBusinessRaw(KEY);
    if (!raw) {
      if (isSeedDataDisabled()) return [];
      saveSuggestions(SEED);
      return SEED;
    }
    const parsed = JSON.parse(raw) as Suggestion[];
    return Array.isArray(parsed) ? parsed : isSeedDataDisabled() ? [] : SEED;
  } catch {
    return isSeedDataDisabled() ? [] : SEED;
  }
}

export function saveSuggestions(rows: Suggestion[]) {
  if (rows.length > 0) markSystemDataActive();
  void writeBusinessRaw(KEY, JSON.stringify(rows));
}

export function nextSuggestionId(rows: Suggestion[]): string {
  const max = rows.reduce((m, r) => Math.max(m, Number(r.id.replace(/[^\d]/g, "")) || 0), 0);
  return `SUG-${String(max + 1).padStart(3, "0")}`;
}

export const SUGGESTION_CATEGORIES = [
  "تحسين خدمة",
  "منتج جديد",
  "اقتراح مالي",
  "تحسين عمليات",
  "أخرى",
];
