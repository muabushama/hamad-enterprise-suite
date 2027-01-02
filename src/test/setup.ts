import "@testing-library/jest-dom";
import { beforeEach } from "vitest";
import { installStorageCloudBridge } from "@/lib/cloudSync";
import { cancelPendingBusinessWrites } from "@/lib/db/write";
import { clearCommittedCache } from "@/lib/erpCommittedCache";
import { resetEmployeesCache } from "@/lib/employeesStorage";
import { clearGooglePayrollMemory } from "@/lib/googlePayrollStorage";
import { resetPayrollWriteCache } from "@/lib/payrollStorage";

installStorageCloudBridge();

beforeEach(() => {
  cancelPendingBusinessWrites();
  clearCommittedCache();
  resetEmployeesCache();
  resetPayrollWriteCache();
  clearGooglePayrollMemory();
});

Object.defineProperty(window, "matchMedia", {
  writable: true,
  value: (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => {},
  }),
});
