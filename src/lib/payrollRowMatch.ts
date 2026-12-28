export function normalizePayrollCode(value?: string | null): string {
  const raw = String(value ?? "").trim();
  if (!raw) return "";
  const emp = raw.match(/^EMP-?0*(\d+)$/i);
  if (emp) return `emp-${emp[1]}`;
  const compact = raw.replace(/\s+/g, "");
  if (/^0*\d+$/.test(compact)) return compact.replace(/^0+/, "") || "0";
  const digits = compact.replace(/\D/g, "");
  if (digits && !/[a-zA-Z]/.test(compact)) return digits.replace(/^0+/, "") || "0";
  return compact.toLowerCase();
}

/** EMP-015 و 015 و emp-15 نفس الكود — من غير ما EMP-013 يتلخبط مع 0001 */
export function payrollCodeAliases(value?: string | null): string[] {
  const raw = String(value ?? "").trim();
  if (!raw) return [];
  const norm = normalizePayrollCode(raw);
  const out = new Set<string>([norm, raw.toLowerCase(), raw.replace(/\s+/g, "").toLowerCase()]);
  const emp = raw.match(/^EMP-?0*(\d+)$/i) || norm.match(/^emp-(\d+)$/i);
  if (emp) {
    const n = emp[1];
    out.add(`emp-${n}`);
    out.add(n);
    out.add(n.padStart(3, "0"));
  } else if (/^\d+$/.test(norm)) {
    out.add(`emp-${norm}`);
  }
  return [...out].filter(Boolean);
}

export function payrollCodesMatch(left?: string | null, right?: string | null): boolean {
  const a = payrollCodeAliases(left);
  if (!a.length) return false;
  const b = new Set(payrollCodeAliases(right));
  return a.some((item) => b.has(item));
}

export function employeeCodeCandidates(emp: { id: string; salaryCode?: string }): string[] {
  return [...new Set([emp.salaryCode, emp.id, emp.id.replace(/^EMP-?/i, "")].flatMap((value) => payrollCodeAliases(value)))];
}

export function employeeMatchesPayrollCode(emp: { id: string; salaryCode?: string }, code?: string | null): boolean {
  return payrollCodesMatch(code, emp.id) || payrollCodesMatch(code, emp.salaryCode);
}

function namesEqual(left?: string | null, right?: string | null): boolean {
  const a = String(left || "").replace(/\s+/g, " ").trim();
  const b = String(right || "").replace(/\s+/g, " ").trim();
  return Boolean(a && b && a === b);
}

export function payrollRowMatchesEmployee(
  row: { id?: string; code?: string; name?: string },
  emp: { id: string; name: string; salaryCode?: string },
): boolean {
  if (row.id && row.id === emp.id) return true;
  if (employeeMatchesPayrollCode(emp, row.code) || employeeMatchesPayrollCode(emp, row.id)) return true;
  return namesEqual(row.name, emp.name);
}

export function pickStoredRowForEmployee<T extends { id: string; code?: string; name?: string }>(
  stored: T[],
  emp: { id: string; name: string; salaryCode?: string },
  alreadyUsed?: Set<string>,
): T | undefined {
  const unused = stored.filter((row) => !alreadyUsed?.has(row.id));
  const byCode = unused.filter(
    (row) => employeeMatchesPayrollCode(emp, row.code) || employeeMatchesPayrollCode(emp, row.id),
  );
  if (byCode.length === 1) return byCode[0];
  if (byCode.length > 1) {
    return byCode.find((row) => row.id !== emp.id) || byCode[0];
  }
  const named = unused.filter((row) => namesEqual(row.name, emp.name));
  if (named.length === 1) return named[0];
  const byCodeAndName = unused.find(
    (row) => namesEqual(row.name, emp.name) && employeeMatchesPayrollCode(emp, row.code),
  );
  if (byCodeAndName) return byCodeAndName;
  const byId = unused.find((row) => row.id === emp.id);
  if (byId) return byId;
  return named[0];
}

export function payrollIdentityKey(row: { employeeId?: string; id?: string; code?: string; name?: string }) {
  const id = String(row.employeeId || "").trim() || String(row.id || "").trim();
  if (id) return `id:${id.toUpperCase()}`;
  const code = normalizePayrollCode(row.code);
  if (code) return `code:${code}`;
  const name = String(row.name || "").replace(/\s+/g, "");
  if (name) return `name:${name}`;
  return "";
}

/** صف واحد لكل موظف — يفضل المربوط بالشيت والأصغر رقم صف */
export function uniqueRowsByPayrollIdentity<
  T extends { employeeId?: string; id?: string; code?: string; name?: string; sheetRow?: number; sheetLinked?: boolean; payrollRowId?: string },
>(rows: T[]): T[] {
  const best = new Map<string, T>();
  const order: string[] = [];
  rows.forEach((row, index) => {
    const key = payrollIdentityKey(row) || `row:${row.payrollRowId || index}`;
    const prev = best.get(key);
    if (!prev) {
      best.set(key, row);
      order.push(key);
      return;
    }
    const prevLinked = prev.sheetLinked ? 1 : 0;
    const nextLinked = row.sheetLinked ? 1 : 0;
    const prevSheet = Number(prev.sheetRow || 9999);
    const nextSheet = Number(row.sheetRow || 9999);
    if (nextLinked > prevLinked || (nextLinked === prevLinked && nextSheet < prevSheet)) {
      best.set(key, row);
    }
  });
  return order.map((key) => best.get(key)!);
}
