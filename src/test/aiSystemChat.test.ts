import { describe, expect, it } from "vitest";
import { answerQuestion, detectIntent } from "@/lib/ai/questionEngine";
import { generateAnswer } from "@/lib/ai/generateAnswer";
import { buildSystemSnapshot, type SystemSnapshot } from "@/lib/ai/systemIndex";
import { classifyCompanyIntent, trainCompanyModel } from "@/lib/ai/companyModel";

function emptySnap(over: Partial<SystemSnapshot> = {}): SystemSnapshot {
  return {
    builtAt: new Date().toISOString(),
    sales: [],
    purchases: [],
    products: [],
    customers: [],
    suppliers: [],
    monthly: { sales: [], purchases: [], profit: [], returns: [], collections: [] },
    totals: {
      salesCount: 0,
      salesTotal: 0,
      salesSubtotal: 0,
      salesPaid: 0,
      receivable: 0,
      purchasesCount: 0,
      purchasesTotal: 0,
      payable: 0,
      salesReturns: 0,
      purchaseReturns: 0,
      grossProfit: 0,
      grossMarginPct: 0,
      collections: 0,
      stockQty: 0,
      stockValue: 0,
      productCount: 0,
      customerCount: 0,
      supplierCount: 0,
      shipmentCount: 0,
      planCount: 0,
    },
    lowStock: [],
    deadStock: [],
    companyName: "أبناء محمد التمنه",
    employees: [],
    attendanceToday: [],
    leaves: [],
    tasks: [],
    treasury: { count: 0, total: 0 },
    posCount: 0,
    ...over,
  };
}

describe("شات بيانات السيستم", () => {
  it("يفهم أسئلة الموظفين والحضور والمهام", () => {
    expect(detectIntent("إيه ملخص الموظفين").intent).toBe("hr_summary");
    expect(detectIntent("مين حضر النهاردة").intent).toBe("attendance");
    expect(detectIntent("إيه الإجازات").intent).toBe("leaves");
    expect(detectIntent("إيه المهام المفتوحة").intent).toBe("tasks");
    expect(detectIntent("إيه حركة الخزينة").intent).toBe("treasury");
  });

  it("يجاوب من بيانات الموظف بدون موديل خارجي", () => {
    const snap = emptySnap({
      employees: [
        {
          id: "EMP-9",
          name: "ياسر التمنه",
          department: "المبيعات",
          position: "مدير",
          status: "active",
          phone: "01000000000",
          salary: "10,000",
        },
      ],
      attendanceToday: [
        {
          employeeId: "EMP-9",
          name: "ياسر التمنه",
          department: "المبيعات",
          checkIn: "08:10",
          checkOut: "",
          status: "active",
          location: "المحل",
        },
      ],
    });
    const answer = answerQuestion("بيانات ياسر التمنه", snap);
    expect(answer.intent).toBe("lookup_employee");
    expect(answer.text).toContain("ياسر التمنه");
    expect(answer.text).toContain("EMP-9");
    expect(answer.bullets?.some((b) => b.includes("08:10"))).toBe(true);
  });

  it("يبحث في الأسماء لو السؤال مش من القوالب", () => {
    const snap = emptySnap({
      products: [
        {
          productId: "p1",
          sku: "SKU-1",
          name: "مروحة سقف",
          categoryPath: "",
          qtySold: 12,
          revenue: 24000,
          cost: 12000,
          profit: 12000,
          qtyPurchased: 20,
          stockQty: 8,
          stockValue: 8000,
          salePrice: 2000,
          purchasePrice: 1000,
          hasShippingDims: false,
          cbmPerUnit: 0,
        },
      ],
    });
    const answer = answerQuestion("قولي عن مروحة سقف", snap);
    expect(answer.text).toMatch(/مروحة/);
    expect(answer.sources.join(" ")).toMatch(/منتج/);
  });

  it("يتدرب على بيانات الشركة ويصنف سؤال باسم موظف", () => {
    localStorage.setItem(
      "erp_employees_v1",
      JSON.stringify([
        {
          id: "EMP-77",
          name: "نادر التمنه",
          department: "المبيعات",
          position: "مندوب",
          status: "active",
          phone: "",
          salary: "",
        },
      ]),
    );
    const status = trainCompanyModel(true);
    expect(status.ready).toBe(true);
    expect(status.examples).toBeGreaterThan(1000);
    expect(buildSystemSnapshot(true).employees.some((e) => e.name.includes("نادر"))).toBe(true);
    const hit = classifyCompanyIntent("بيانات نادر التمنه");
    expect(hit?.intent).toBe("lookup_employee");
  });

  it("يولد رد من بيانات الموظف مش من إجابة جاهزة", () => {
    const snap = emptySnap({
      companyName: "أبناء محمد التمنه",
      employees: [
        {
          id: "EMP-9",
          name: "ياسر التمنه",
          department: "المبيعات",
          position: "مدير",
          status: "active",
          phone: "01000000000",
          salary: "10,000",
        },
      ],
    });
    const a = generateAnswer("عايز أعرف وضع ياسر التمنه", snap);
    const b = generateAnswer("إيه المبيعات؟", snap);
    expect(a.text).toContain("ياسر التمنه");
    expect(a.text).toContain("EMP-9");
    expect(b.text).not.toBe(a.text);
  });
});
