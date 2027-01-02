import { describe, expect, it } from "vitest";
import { filterAndSortRows, type DataTableColumn } from "@/components/DataTable";

const columns: DataTableColumn[] = [
  { key: "id", label: "رقم" },
  { key: "customer", label: "العميل" },
  { key: "amount", label: "المبلغ" },
  { key: "date", label: "التاريخ", filter: "date" },
  { key: "actions", label: "إجراءات" },
];

const rows = [
  { id: "POS-001", customer: "أحمد", amount: "100", date: "2026-12-01" },
  { id: "POS-002", customer: "منى", amount: "250", date: "2026-12-15" },
  { id: "POS-003", customer: "أحمد علي", amount: "80", date: "2027-01-02" },
];

describe("DataTable filterAndSortRows", () => {
  it("defaults newest date first", () => {
    const next = filterAndSortRows(rows, columns, {}, "date", "desc");
    expect(next.map((r) => r.id)).toEqual(["POS-003", "POS-002", "POS-001"]);
  });

  it("filters date from/to inclusive", () => {
    const next = filterAndSortRows(
      rows,
      columns,
      { dateFrom: "2026-12-01", dateTo: "2026-12-15" },
      "date",
      "desc",
    );
    expect(next.map((r) => r.id)).toEqual(["POS-002", "POS-001"]);
  });

  it("filters text columns and skips actions", () => {
    const next = filterAndSortRows(rows, columns, { customer: "أحمد" }, "date", "desc");
    expect(next.map((r) => r.id)).toEqual(["POS-003", "POS-001"]);
  });
});
