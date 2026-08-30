import type { DemoSession } from "@/lib/demoAuth";
import { loadEmployees, DEFAULT_EMPLOYEES } from "@/lib/employeesStorage";
import { loadHrStaff } from "@/lib/hrStaffStorage";

export type ChatParticipant = {
  id: string;
  name: string;
  subtitle?: string;
};

export function getChatParticipantFromAuth(params: {
  demoSession: DemoSession | null;
  userId?: string;
  displayEmail?: string;
  employeeId?: string;
  employeeName?: string;
  hrStaffName?: string;
}): ChatParticipant | null {
  const { demoSession, userId, displayEmail, employeeId, employeeName, hrStaffName } = params;

  if (demoSession?.mode === "employee" && demoSession.employeeId) {
    return {
      id: `emp:${demoSession.employeeId}`,
      name: demoSession.employeeName || "موظف",
      subtitle: "موظف",
    };
  }
  if (demoSession?.mode === "hr" && demoSession.hrStaffId) {
    return {
      id: `hr:${demoSession.hrStaffId}`,
      name: demoSession.hrStaffName || "موارد بشرية",
      subtitle: "HR",
    };
  }
  if (demoSession?.mode === "admin") {
    return { id: "admin:main", name: "المدير العام", subtitle: "إدارة" };
  }
  if (userId) {
    if (employeeId) {
      return {
        id: `emp:${employeeId}`,
        name: employeeName || displayEmail || "موظف",
        subtitle: "موظف",
      };
    }
    return {
      id: `user:${userId}`,
      name: displayEmail?.split("@")[0] || "مستخدم",
      subtitle: "حساب نظام",
    };
  }
  return null;
}

export function listChatContacts(excludeId: string | null): ChatParticipant[] {
  const contacts: ChatParticipant[] = [
    { id: "admin:main", name: "المدير العام", subtitle: "إدارة" },
  ];

  loadEmployees(DEFAULT_EMPLOYEES).forEach((e) => {
    if (e.status === "active") {
      contacts.push({
        id: `emp:${e.id}`,
        name: e.name,
        subtitle: `${e.department} — ${e.position}`,
      });
    }
  });

  loadHrStaff().forEach((h) => {
    contacts.push({
      id: `hr:${h.id}`,
      name: h.name,
      subtitle: "موارد بشرية",
    });
  });

  const seen = new Set<string>();
  return contacts.filter((c) => {
    if (excludeId && c.id === excludeId) return false;
    if (seen.has(c.id)) return false;
    seen.add(c.id);
    return true;
  });
}

export function sortParticipantPair(a: string, b: string): [string, string] {
  return a < b ? [a, b] : [b, a];
}
