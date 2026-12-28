import { beforeEach, describe, expect, it } from "vitest";
import { loadReceipts, nextReceiptId, saveReceipts, type ReceiptRow } from "@/lib/receiptsStorage";

const KEY = "erp_receipts_v1";

function voucher(id: string): ReceiptRow {
  return {
    id,
    date: "2026-11-19",
    supplier: "مورد",
    countryOfOrigin: "مصر",
    serialRef: "",
    warehouseName: "مخزن الفاره",
    roomName: "",
    bayName: "",
    columnName: "",
    shelfName: "",
    items: 1,
    qty: 2,
    receivedBy: "موظف",
    warehouseManager: "مسؤول",
    status: "pending",
  };
}

describe("invoice voucher persistence", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("keeps a saved voucher after reload", () => {
    saveReceipts([voucher("REC-9001")]);
    expect(loadReceipts([]).map((r) => r.id)).toEqual(["REC-9001"]);
  });

  it("does not reuse seed ids REC-001 / REC-002", () => {
    const id = nextReceiptId([voucher("REC-001"), voucher("REC-002")]);
    expect(id).not.toBe("REC-001");
    expect(id).not.toBe("REC-002");
  });

  it("does not wipe stored vouchers when an empty list is not saved", () => {
    saveReceipts([voucher("REC-9001")]);
    expect(loadReceipts([]).map((r) => r.id)).toEqual(["REC-9001"]);
    expect(localStorage.getItem(KEY)).toContain("REC-9001");
  });
});
