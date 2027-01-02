import { loadEmployees, type StoredEmployee } from "@/lib/employeesStorage";
import { readBusinessRaw, writeBusinessRaw } from "@/lib/erpStore";

const ALERT_KEY = "erp_contract_renewal_alerts_sent";

function daysUntil(dateStr: string): number {
  const end = new Date(dateStr);
  const now = new Date();
  return Math.ceil((end.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
}

export function employeesNeedingContractRenewal(withinDays = 30): StoredEmployee[] {
  return loadEmployees([]).filter((e) => {
    if (!e.contractEndDate || e.status !== "active") return false;
    const d = daysUntil(e.contractEndDate);
    return d >= 0 && d <= withinDays;
  });
}

export function markRenewalAlertSent(employeeId: string) {
  const sent = getSentRenewalIds();
  if (!sent.includes(employeeId)) {
    sent.push(employeeId);
    void writeBusinessRaw(ALERT_KEY, JSON.stringify(sent));
  }
}

export function getSentRenewalIds(): string[] {
  try {
    const raw = readBusinessRaw(ALERT_KEY);
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
}

export function shouldNotifyRenewal(employeeId: string): boolean {
  return !getSentRenewalIds().includes(employeeId);
}
