import { isSeedDataDisabled, markSystemDataActive } from "@/lib/systemDataBackup";
import { readBusinessRaw, writeBusinessRaw } from "@/lib/erpStore";

const KEY = "erp_maintenance_jobs_v2";

export type MaintenanceStatus =
  | "pending"
  | "in_progress"
  | "waiting_customer"
  | "completed"
  | "delivered"
  | "cancelled";

export type MaintenanceJob = {
  id: string;
  invoiceRef: string;
  customer: string;
  phone: string;
  product: string;
  productCode: string;
  chassisNo: string;
  faultType: string;
  maintenanceType: "free" | "paid";
  technician: string;
  status: MaintenanceStatus;
  warrantyStatus: "in_warranty" | "out_warranty";
  receivedDate: string;
  completedDate: string;
  appointmentAt: string;
  laborHours: number;
  laborRate: number;
  partsCost: number;
  discount: number;
  chargedToCustomer: number;
  notes: string;
  customerApproved: boolean;
};

export const DEFECT_TYPES = [
  "عطل مكونات",
  "مشكلة أداء",
  "تلف جسدي",
  "بطارية",
  "فرامل",
  "أخرى",
];

export function calcMaintenanceCosts(job: MaintenanceJob) {
  const laborCost = Math.round(job.laborHours * job.laborRate);
  const totalCost = laborCost + job.partsCost;
  const netProfit = Math.max(0, job.chargedToCustomer - totalCost + job.discount);
  return { laborCost, totalCost, netProfit };
}

const SEED: MaintenanceJob[] = [
  {
    id: "JC-001",
    invoiceRef: "INV-001",
    customer: "سامي حسن",
    phone: "01012345678",
    product: "اسكوتر Yadea T9",
    productCode: "A0196B",
    chassisNo: "YD-T9-2026-00003",
    faultType: "بطارية",
    maintenanceType: "free",
    technician: "محمد الفني",
    status: "in_progress",
    warrantyStatus: "in_warranty",
    receivedDate: "2026-04-10",
    completedDate: "",
    appointmentAt: "2026-04-12",
    laborHours: 2,
    laborRate: 75,
    partsCost: 0,
    discount: 0,
    chargedToCustomer: 0,
    notes: "ضمن الضمان",
    customerApproved: true,
  },
];

export function loadMaintenanceJobs(): MaintenanceJob[] {
  try {
    const raw = readBusinessRaw(KEY);
    if (!raw) {
      if (isSeedDataDisabled()) return [];
      saveMaintenanceJobs(SEED);
      return SEED;
    }
    const parsed = JSON.parse(raw) as MaintenanceJob[];
    return Array.isArray(parsed) ? parsed : isSeedDataDisabled() ? [] : SEED;
  } catch {
    return isSeedDataDisabled() ? [] : SEED;
  }
}

export function saveMaintenanceJobs(rows: MaintenanceJob[]) {
  if (rows.length > 0) markSystemDataActive();
  void writeBusinessRaw(KEY, JSON.stringify(rows));
}

export function nextMaintenanceJobId(rows: MaintenanceJob[]): string {
  const max = rows.reduce((m, r) => Math.max(m, Number(r.id.replace(/[^\d]/g, "")) || 0), 0);
  return `JC-${String(max + 1).padStart(3, "0")}`;
}
