import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  applyAuthoritativeSyncRows,
  collectLocalPushRows,
  installStorageCloudBridge,
} from "@/lib/cloudSync";
import { putCommitted } from "@/lib/erpCommittedCache";
import { HR_DIRECT_FLAG_KEY } from "@/lib/hrDirectKeys";
import { fetchHrKeysFromServer, purgePoisonedHrCursor, refreshHrFromServer, supabaseKvInUrl } from "@/lib/hrDirectFetch";

const LAST_SEEN = "erp_cloud_sync_last_seen_v1";
const META = "erp_cloud_sync_meta_v1";
const OUTBOX = "erp_cloud_sync_outbox_v1";
const EMPLOYEES = "erp_employees_v1";

function employeesValue(salary: string) {
  return JSON.stringify([{ id: "EMP-018", name: "موظف 18", salary, salaryCode: "EMP-018", status: "active" }]);
}

describe("HR direct supabase read", () => {
  it("builds PostgREST in() without quotes or cache-bust params", () => {
    const url = supabaseKvInUrl(
      "https://example.supabase.co",
      "eltemna-group",
      ["erp_attendance_v2", "erp_attendance_presence_v1"],
    );
    expect(url).toContain("storage_key=in.(erp_attendance_v2,erp_attendance_presence_v1)");
    expect(url).not.toContain("%22");
    expect(url).not.toMatch(/[?&]t=/);
  });

  beforeEach(() => {
    localStorage.clear();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("purges last_seen and local employees once without queuing an outbox remove", async () => {
    installStorageCloudBridge();
    localStorage.setItem(EMPLOYEES, employeesValue("8000"));
    localStorage.setItem(LAST_SEEN, "9999999999999");
    localStorage.setItem(META, JSON.stringify({ [EMPLOYEES]: 9_999_999_999_999 }));
    localStorage.setItem(
      OUTBOX,
      JSON.stringify({
        [EMPLOYEES]: { kind: "set", value: employeesValue("8000"), updated_at_ms: 9_999_999_999_999 },
      }),
    );

    expect(await purgePoisonedHrCursor()).toBe(true);
    expect(localStorage.getItem(EMPLOYEES)).toBeNull();
    expect(localStorage.getItem(LAST_SEEN)).toBeNull();
    expect(localStorage.getItem(HR_DIRECT_FLAG_KEY)).toBe("done");
    const outbox = JSON.parse(localStorage.getItem(OUTBOX) || "{}") as Record<string, { kind?: string }>;
    expect(outbox[EMPLOYEES]).toBeUndefined();

    localStorage.setItem(EMPLOYEES, employeesValue("1111"));
    expect(await purgePoisonedHrCursor()).toBe(false);
    expect(JSON.parse(localStorage.getItem(EMPLOYEES) || "[]")[0]?.salary).toBe("1111");
  });

  it("authoritative apply overwrites a newer local timestamp", () => {
    installStorageCloudBridge();
    localStorage.setItem(EMPLOYEES, employeesValue("8000"));
    localStorage.setItem(META, JSON.stringify({ [EMPLOYEES]: Date.now() + 60_000 }));
    applyAuthoritativeSyncRows([
      {
        storage_key: EMPLOYEES,
        value: employeesValue("9500"),
        updated_at_ms: 1,
      },
    ]);
    expect(JSON.parse(localStorage.getItem(EMPLOYEES) || "[]")[0]?.salary).toBe("9500");
    expect(JSON.parse(localStorage.getItem(META) || "{}")[EMPLOYEES]).toBe(1);
  });

  it("skips HR keys in collectLocalPushRows even if they linger in the outbox", () => {
    localStorage.setItem(EMPLOYEES, employeesValue("8000"));
    localStorage.setItem(META, JSON.stringify({ [EMPLOYEES]: 1_700_000_000_000 }));
    localStorage.removeItem(OUTBOX);
    expect(collectLocalPushRows().some((row) => row.key === EMPLOYEES)).toBe(false);
    localStorage.setItem(
      OUTBOX,
      JSON.stringify({
        [EMPLOYEES]: { kind: "set", value: employeesValue("8000"), updated_at_ms: 1_700_000_000_000 },
      }),
    );
    expect(collectLocalPushRows().some((row) => row.key === EMPLOYEES)).toBe(false);
  });

  it("fetchHrKeysFromServer reads hydrated SQL cache, not KV", async () => {
    installStorageCloudBridge();
    putCommitted(EMPLOYEES, employeesValue("12000"), 42, "server");
    const rows = await fetchHrKeysFromServer();
    const employees = rows.find((row) => row.storage_key === EMPLOYEES);
    expect(employees?.value).toContain("12000");
    expect(employees?.updated_at_ms).toBe(42);
  });

  it("refreshHrFromServer writes the SQL salary over poisoned local cache", async () => {
    installStorageCloudBridge();
    localStorage.setItem(EMPLOYEES, employeesValue("8000"));
    localStorage.setItem(LAST_SEEN, "9999999999999");
    const hydrate = await import("@/lib/db/hydrate");
    vi.spyOn(hydrate, "hydrateDomain").mockImplementation(async (key) => {
      if (key === EMPLOYEES) {
        putCommitted(key, employeesValue("12000"), 10, "server");
        return employeesValue("12000");
      }
      return "[]";
    });
    await refreshHrFromServer();
    expect(JSON.parse(localStorage.getItem(EMPLOYEES) || "[]")[0]?.salary).toBe("12000");
    expect(localStorage.getItem(HR_DIRECT_FLAG_KEY)).toBe("done");
  });

  it("drops seeded employees from the SQL employees payload", async () => {
    installStorageCloudBridge();
    const { DEFAULT_EMPLOYEES } = await import("@/lib/employeesStorage");
    const hydrate = await import("@/lib/db/hydrate");
    const payload = JSON.stringify([
      ...DEFAULT_EMPLOYEES,
      { id: "EMP-018", name: "موظف 18", salary: "12000", salaryCode: "EMP-018", status: "active" },
    ]);
    vi.spyOn(hydrate, "hydrateDomain").mockImplementation(async (key) => {
      if (key === EMPLOYEES) {
        putCommitted(key, payload, 10, "server");
        return payload;
      }
      return "[]";
    });
    await refreshHrFromServer();
    const ids = (JSON.parse(localStorage.getItem(EMPLOYEES) || "[]") as Array<{ id: string }>).map((emp) => emp.id);
    expect(ids).toEqual(["EMP-018"]);
  });
});
