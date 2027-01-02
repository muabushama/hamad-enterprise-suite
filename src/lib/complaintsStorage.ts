import { isSeedDataDisabled, markSystemDataActive } from "@/lib/systemDataBackup";
import { readBusinessRaw, writeBusinessRaw } from "@/lib/erpStore";

const KEY = "erp_complaints_v1";

export type ComplaintStatus =
  | "new"
  | "assigned"
  | "in_progress"
  | "waiting_customer"
  | "resolved"
  | "closed";

export type Complaint = {
  id: string;
  customerName: string;
  customerRef: string;
  details: string;
  createdAt: string;
  department: string;
  problemType: string;
  priority: string;
  status: ComplaintStatus;
  assignedTo: string;
  resolutionPlan: string;
  customerContactAt: string;
  actionsTaken: string;
  closureNotes: string;
  satisfactionScore: number | null;
  attachments: string[];
};

const SEED: Complaint[] = [
  {
    id: "CMP-001",
    customerName: "شركة النور",
    customerRef: "CUST-001",
    details: "منتج تالف عند الاستلام",
    createdAt: "2026-04-10T09:00:00",
    department: "خدمة العملاء",
    problemType: "منتج تالف",
    priority: "عاجلة",
    status: "in_progress",
    assignedTo: "أحمد خدمة العملاء",
    resolutionPlan: "استبدال القطعة خلال 48 ساعة",
    customerContactAt: "2026-04-11",
    actionsTaken: "تم فحص المنتج واعتماد الاستبدال",
    closureNotes: "",
    satisfactionScore: null,
    attachments: [],
  },
];

export function loadComplaints(): Complaint[] {
  try {
    const raw = readBusinessRaw(KEY);
    if (!raw) {
      if (isSeedDataDisabled()) return [];
      saveComplaints(SEED);
      return SEED;
    }
    const parsed = JSON.parse(raw) as Complaint[];
    return Array.isArray(parsed) ? parsed : isSeedDataDisabled() ? [] : SEED;
  } catch {
    return isSeedDataDisabled() ? [] : SEED;
  }
}

export function saveComplaints(rows: Complaint[]) {
  if (rows.length > 0) markSystemDataActive();
  void writeBusinessRaw(KEY, JSON.stringify(rows));
}

export function nextComplaintId(rows: Complaint[]): string {
  const max = rows.reduce((m, r) => {
    const n = Number(r.id.replace(/[^\d]/g, ""));
    return Number.isFinite(n) ? Math.max(m, n) : m;
  }, 0);
  return `CMP-${String(max + 1).padStart(3, "0")}`;
}

export const COMPLAINT_PROBLEM_TYPES = ["منتج تالف", "تأخير تسليم", "خدمة غير مرضية", "أخرى"];
export const COMPLAINT_PRIORITIES = ["عاجلة", "متوسطة", "بسيطة"];
export const COMPLAINT_DEPARTMENTS = ["خدمة العملاء", "المنتجات", "التوصيل", "المبيعات"];
export const COMPLAINT_STATUSES: Record<ComplaintStatus, string> = {
  new: "جديدة",
  assigned: "مُسنَدة",
  in_progress: "جاري العمل",
  waiting_customer: "بانتظار العميل",
  resolved: "تم الحل",
  closed: "مغلقة",
};
