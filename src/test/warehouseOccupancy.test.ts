import { describe, expect, it, beforeEach } from "vitest";
import { recomputeWarehouseOccupancy, warehouseEffectiveCapacity } from "@/lib/warehouseOccupancy";
import { isUnplacedLocation } from "@/lib/placementLocation";

const WAREHOUSES_KEY = "erp_warehouses_structure_v1";
const INVENTORY_KEY = "erp_inventory_v1";

describe("warehouse occupancy after placement", () => {
  beforeEach(() => {
    localStorage.removeItem("erp_system_data_wiped");
    localStorage.removeItem("erp_demo_data_cleared");
    localStorage.setItem(
      WAREHOUSES_KEY,
      JSON.stringify([
        {
          id: "WH-TEST-1",
          code: "TWH1",
          year: 2026,
          name: "مخزن اختبار إشغال",
          location: "",
          type: "عادي",
          capacity: 0,
          used: 0,
          isActive: true,
          notes: "",
          rooms: [
            {
              id: "R1",
              name: "غرفة",
              bays: [
                {
                  id: "B1",
                  name: "باكية 1",
                  columns: [
                    {
                      id: "C1",
                      name: "عمود 1",
                      slots: [
                        { id: "S1", name: "A-01", type: "letter" },
                        { id: "S2", name: "A-02", type: "letter" },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ]),
    );
    localStorage.setItem(
      INVENTORY_KEY,
      JSON.stringify([
        {
          id: "TWH1-PR001",
          productCode: "TWH1-PR001",
          warehouseCode: "TWH1",
          name: "صنف غير مسكّن",
          category: "",
          origin: "",
          warehouseName: "مخزن اختبار إشغال",
          roomName: "غرفة",
          bayName: "غير محدد",
          shelfName: "غير محدد",
          qty: 80,
          unit: "قطعة",
          minQty: 0,
          status: "in_stock",
        },
        {
          id: "TWH1-PR002",
          productCode: "TWH1-PR002",
          warehouseCode: "TWH1",
          name: "صنف مسكّن",
          category: "",
          origin: "",
          warehouseName: "مخزن اختبار إشغال",
          roomName: "غرفة",
          bayName: "باكية 1",
          columnName: "عمود 1",
          shelfName: "A-01",
          qty: 25,
          unit: "قطعة",
          minQty: 0,
          status: "in_stock",
        },
      ]),
    );
  });

  it("treats incomplete bay/shelf as unplaced", () => {
    expect(isUnplacedLocation("غير محدد", "غير محدد")).toBe(true);
    expect(isUnplacedLocation("باكية 1", "A-01")).toBe(false);
  });

  it("counts only placed qty and fills capacity from slots when zero", () => {
    const next = recomputeWarehouseOccupancy();
    const wh = next.find((w) => w.id === "WH-TEST-1" || w.code === "TWH1");
    expect(wh).toBeTruthy();
    expect(wh!.used).toBe(25);
    expect(warehouseEffectiveCapacity(wh!)).toBe(2);
    expect(wh!.capacity).toBe(2);
  });
});
