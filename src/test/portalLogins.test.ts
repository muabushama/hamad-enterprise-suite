import { beforeEach, describe, expect, it } from "vitest";
import { hashAccountPassword, tryDemoEmployeeLogin } from "@/lib/demoAuth";
import {
  hydratePortalLoginsFromEmployees,
  tryPortalEmployeeLogin,
  upsertPortalLogin,
} from "@/lib/portalLogins";

describe("employee portal login", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("lets an employee sign in from the dedicated portal store", async () => {
    const hash = await hashAccountPassword("secret-011");
    upsertPortalLogin({
      employeeId: "EMP-011",
      employeeName: "نادر أحمد الطوخي",
      loginEmail: "nader@eltemna.com",
      loginPasswordHash: hash,
    });

    const byEmail = await tryPortalEmployeeLogin("nader@eltemna.com", "secret-011");
    expect(byEmail?.employeeId).toBe("EMP-011");
    expect(byEmail?.mode).toBe("employee");

    const byCode = await tryPortalEmployeeLogin("EMP-011", "secret-011");
    expect(byCode?.employeeId).toBe("EMP-011");
  });

  it("still matches employee rows after RTL marks and uppercase email", async () => {
    const hash = await hashAccountPassword("abc123");
    const employees = [
      {
        id: "EMP-011",
        name: "نادر أحمد الطوخي",
        loginEmail: "\u200fNader@Eltemna.com",
        loginPasswordHash: hash,
      },
    ];
    hydratePortalLoginsFromEmployees(employees);

    const rowHit = await tryDemoEmployeeLogin("nader@eltemna.com", "abc123", employees);
    expect(rowHit?.employeeId).toBe("EMP-011");

    const portalHit = await tryPortalEmployeeLogin("\u200eNADER@eltemna.com", "abc123");
    expect(portalHit?.employeeId).toBe("EMP-011");
  });
});
