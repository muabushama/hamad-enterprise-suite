import { beforeEach, describe, expect, it } from "vitest";
import {
  LOGIN_REMEMBER_KEY,
  purgeRememberedLogin,
  readRememberedLoginId,
  setRememberSession,
  writeRememberedLoginId,
} from "@/lib/loginRemember";
import { DEMO_SESSION_KEY, readDemoSession, writeDemoSession } from "@/lib/demoAuth";

describe("login remember purge", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it("removes stored last-login email and password", () => {
    localStorage.setItem(LOGIN_REMEMBER_KEY, JSON.stringify({ email: "last@example.com", password: "secret" }));
    purgeRememberedLogin();
    expect(localStorage.getItem(LOGIN_REMEMBER_KEY)).toBeNull();
  });

  it("remembers only the login id, never a password", () => {
    writeRememberedLoginId("EMP-011");
    expect(readRememberedLoginId()).toBe("EMP-011");
    expect(JSON.parse(localStorage.getItem("erp_login_remember_id_v2") || "{}").password).toBeUndefined();
    writeRememberedLoginId(null);
    expect(readRememberedLoginId()).toBe("");
  });

  it("drops a remember blob that still contains a password", () => {
    localStorage.setItem("erp_login_remember_id_v2", JSON.stringify({ loginId: "x", password: "secret" }));
    expect(readRememberedLoginId()).toBe("");
    expect(localStorage.getItem("erp_login_remember_id_v2")).toBeNull();
  });

  it("keeps the session after reload only when remember-me is on", () => {
    const demo = { email: "emp@test.local", mode: "employee" as const, employeeId: "EMP-011" };
    writeDemoSession(demo);
    expect(localStorage.getItem(DEMO_SESSION_KEY)).toBeNull();
    setRememberSession(true);
    writeDemoSession(demo);
    expect(readDemoSession()?.employeeId).toBe("EMP-011");
    expect(localStorage.getItem(DEMO_SESSION_KEY)).toBeTruthy();
    writeDemoSession(null);
    expect(readDemoSession()).toBeNull();
    expect(localStorage.getItem(DEMO_SESSION_KEY)).toBeNull();
  });
});
