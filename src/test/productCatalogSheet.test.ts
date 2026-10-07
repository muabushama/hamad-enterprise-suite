import { beforeEach, describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import { applyCatalogSheetRows, parseCatalogXlsx } from "@/lib/productCatalogSheetIo";
import {
  catalogProductsToAoA,
  catalogSheetColumns,
  foldCatalogHeader,
  formatProductCells,
  keepLocalMedia,
  parseCatalogAoa,
  parseProductCells,
  resolveCatalogHeaderKey,
} from "@/lib/productCatalogSheet";
import { loadCatalog, saveCatalog, type CatalogProduct } from "@/lib/productCatalogStorage";
import { saveSuppliers } from "@/lib/suppliersStorage";
import { ensureDefaultSalesGroups } from "@/lib/salesGroupsStorage";

function seedSupplier() {
  saveSuppliers([
    {
      id: "SUP-T1",
      name: "مورد تجريب",
      codePrefix: "et123",
      country: "مصر",
      phone: "1",
      currency: "EGP",
      balance: "0",
      status: "active",
    },
  ]);
}

function sampleProduct(partial: Partial<CatalogProduct> = {}): CatalogProduct {
  return {
    id: "CAT-100",
    nameAr: "موتور تجريب",
    nameEn: "Test Motor",
    sku: "et1230001",
    warehouseSku: "et1230001",
    supplierCodes: ["et1230001"],
    supplierLinks: [
      {
        supplierId: "SUP-T1",
        supplierName: "مورد تجريب",
        codePrefix: "et123",
        productCode: "et1230001",
        primary: true,
        originCountry: "الصين",
        supplierProductName: "Motor X",
      },
    ],
    barcodes: ["12345678"],
    barcodeType: "code128",
    unitPiece: "قطعة",
    piecesPerUnit: 1,
    saleUnits: [
      { unitName: "قطعة", piecesPerUnit: 1 },
      { unitName: "كرتونة", piecesPerUnit: 12 },
    ],
    saleMode: "final",
    showInSales: true,
    productType: "single",
    defaultSalePrice: 150,
    lastPurchasePrice: 100,
    originCountry: "الصين",
    description: "وصف المنتج",
    openingQty: 0,
    ...partial,
  };
}

describe("product catalog excel sheet", () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem("erp_demo_data_cleared", "true");
    seedSupplier();
    ensureDefaultSalesGroups();
  });

  it("maps every exported header back to the same column key", () => {
    const groups = ensureDefaultSalesGroups();
    const cols = catalogSheetColumns(groups);
    const used = new Set<string>();
    for (const col of cols) {
      const key = resolveCatalogHeaderKey(col.label, cols, used);
      expect(key, col.label).toBe(col.key);
      if (key) used.add(key);
    }
  });

  it("resolves header aliases like كود المنتج", () => {
    const cols = catalogSheetColumns(ensureDefaultSalesGroups());
    expect(resolveCatalogHeaderKey("الكود", cols)).toBe("sku");
    expect(resolveCatalogHeaderKey("اسم المنتج", cols)).toBe("nameAr");
    expect(resolveCatalogHeaderKey("المورد", cols)).toBe("supplier1Name");
  });

  it("round-trips product fields through the same columns", () => {
    const groups = ensureDefaultSalesGroups();
    const product = sampleProduct({
      brandPath: "TechMotor",
      minQtyAlert: 5,
      cbm: 0.12,
      stackable: true,
      salePrices: [{ id: "NP-1", label: "جملة", amount: 120, isDefault: true }],
      multiSalePrices: true,
    });
    const cells = formatProductCells(product, groups);
    const present = new Set(Object.keys(cells));
    const parsed = parseProductCells(cells, present, groups);
    expect(parsed.errors).toEqual([]);
    expect(parsed.values.nameAr).toBe("موتور تجريب");
    expect(parsed.values.sku).toBe("et1230001");
    expect(parsed.values.barcodes).toEqual(["12345678"]);
    expect(parsed.values.saleUnits).toEqual([
      { unitName: "قطعة", piecesPerUnit: 1 },
      { unitName: "كرتونة", piecesPerUnit: 12 },
    ]);
    expect(parsed.values.suppliers?.[0]?.name).toBe("مورد تجريب");
    expect(parsed.values.suppliers?.[0]?.code).toBe("et1230001");
    expect(parsed.values.defaultSalePrice).toBe(150);
    expect(parsed.values.lastPurchasePrice).toBe(100);
    expect(parsed.values.salePrices?.[0]?.label).toBe("جملة");
    expect(parsed.values.salePrices?.[0]?.amount).toBe(120);
    expect(parsed.values.stackable).toBe(true);
    expect(parsed.values.cbm).toBe(0.12);
  });

  it("parses nested pipe encodings", () => {
    const groups = ensureDefaultSalesGroups();
    const parsed = parseProductCells(
      {
        saleUnits: "قطعة=1 | كرتونة=12",
        barcodes: "111 | 222",
        salePrices: "جملة=100* | تجزئة=150",
        comboLines: "SKU-A:2 | SKU-B:1",
      },
      new Set(["saleUnits", "barcodes", "salePrices", "comboLines"]),
      groups,
    );
    expect(parsed.errors).toEqual([]);
    expect(parsed.values.saleUnits).toHaveLength(2);
    expect(parsed.values.barcodes).toEqual(["111", "222"]);
    expect(parsed.values.salePrices?.find((p) => p.isDefault)?.label).toBe("جملة");
    expect(parsed.values.comboLines?.map((l) => l.sku)).toEqual(["SKU-A", "SKU-B"]);
  });

  it("rejects a row missing the arabic name", () => {
    const groups = ensureDefaultSalesGroups();
    const aoa = catalogProductsToAoA([sampleProduct()], groups);
    aoa[1][aoa[0].indexOf("اسم عربي")] = "";
    const result = applyCatalogSheetRows(aoa, []);
    expect(result.added).toBe(0);
    expect(result.rejected[0]?.message).toMatch(/اسم/);
  });

  it("rejects a row without a supplier", () => {
    const groups = ensureDefaultSalesGroups();
    const aoa = catalogProductsToAoA([sampleProduct()], groups);
    aoa[1][aoa[0].indexOf("مورد 1")] = "";
    aoa[1][aoa[0].indexOf("كود مورد 1")] = "";
    const result = applyCatalogSheetRows(aoa, []);
    expect(result.added).toBe(0);
    expect(result.rejected[0]?.message).toMatch(/مورد/);
  });

  it("upserts by sku so edited sheet values land on the same product", () => {
    const existing = sampleProduct({ nameAr: "الاسم القديم", defaultSalePrice: 80 });
    saveCatalog([existing]);
    const groups = ensureDefaultSalesGroups();
    const aoa = catalogProductsToAoA(
      [sampleProduct({ nameAr: "الاسم الجديد", defaultSalePrice: 200, description: "اتعدل" })],
      groups,
    );
    const result = applyCatalogSheetRows(aoa, [existing]);
    expect(result.rejected).toEqual([]);
    expect(result.updated).toBe(1);
    expect(result.added).toBe(0);
    const saved = loadCatalog([])[0];
    expect(saved.id).toBe("CAT-100");
    expect(saved.nameAr).toBe("الاسم الجديد");
    expect(saved.defaultSalePrice).toBe(200);
    expect(saved.description).toBe("اتعدل");
    expect(saved.sku).toBe("et1230001");
  });

  it("rejects duplicate sku rows in the same sheet", () => {
    const groups = ensureDefaultSalesGroups();
    const aoa = catalogProductsToAoA([sampleProduct(), sampleProduct({ id: "CAT-101", nameAr: "تاني" })], groups);
    const result = applyCatalogSheetRows(aoa, []);
    expect(result.rejected.some((r) => r.message.includes("مكرر"))).toBe(true);
  });

  it("adds a new product when sku is new", () => {
    saveCatalog([sampleProduct()]);
    const groups = ensureDefaultSalesGroups();
    const aoa = catalogProductsToAoA(
      [
        sampleProduct({
          id: "",
          sku: "et1230002",
          warehouseSku: "et1230002",
          nameAr: "صنف جديد",
          supplierLinks: [
            {
              supplierId: "SUP-T1",
              supplierName: "مورد تجريب",
              codePrefix: "et123",
              productCode: "et1230002",
              primary: true,
            },
          ],
        }),
      ],
      groups,
    );
    const result = applyCatalogSheetRows(aoa, [sampleProduct()]);
    expect(result.rejected).toEqual([]);
    expect(result.added).toBe(1);
    expect(loadCatalog([]).some((p) => p.sku === "et1230002" && p.nameAr === "صنف جديد")).toBe(true);
    expect(loadCatalog([]).some((p) => p.id === "CAT-100")).toBe(true);
  });

  it("does not wipe a local data-url image when the exported cell is empty", () => {
    const existing = sampleProduct({ imageUrl: "data:image/png;base64,aaa" });
    const groups = ensureDefaultSalesGroups();
    const cells = formatProductCells(existing, groups);
    expect(cells.imageUrl).toBe("");
    expect(keepLocalMedia("data:image/png;base64,aaa", cells.imageUrl, true)).toBe("data:image/png;base64,aaa");
    const aoa = catalogProductsToAoA([existing], groups);
    const result = applyCatalogSheetRows(aoa, [existing]);
    expect(result.rejected).toEqual([]);
    expect(loadCatalog([])[0].imageUrl).toBe("data:image/png;base64,aaa");
  });

  it("round-trips through an xlsx workbook buffer", () => {
    const groups = ensureDefaultSalesGroups();
    const aoa = catalogProductsToAoA([sampleProduct({ nameAr: "من الشيت" })], groups);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), "المنتجات");
    const buf = XLSX.write(wb, { type: "array", bookType: "xlsx" }) as Uint8Array;
    const parsed = parseCatalogXlsx(buf);
    expect(parsed.presentKeys).toContain("sku");
    expect(parsed.presentKeys).toContain("nameAr");
    expect(parsed.rows[0]?.cells.nameAr).toBe("من الشيت");
    expect(parsed.rows[0]?.cells.sku).toBe("et1230001");
  });

  it("accepts folded arabic headers from parseCatalogAoa", () => {
    const parsed = parseCatalogAoa([
      ["كود المنتج", "اسم عربي", "مورد 1", "كود مورد 1"],
      ["et1230009", "صنف يدوي", "مورد تجريب", "et1230009"],
    ]);
    expect(parsed.presentKeys).toEqual(["sku", "nameAr", "supplier1Name", "supplier1Code"]);
    const result = applyCatalogSheetRows(
      [
        ["كود المنتج", "اسم عربي", "مورد 1", "كود مورد 1"],
        ["et1230009", "صنف يدوي", "مورد تجريب", "et1230009"],
      ],
      [],
    );
    expect(result.rejected).toEqual([]);
    expect(result.added).toBe(1);
    expect(loadCatalog([])[0].nameAr).toBe("صنف يدوي");
  });

  it("foldCatalogHeader unifies alef variants", () => {
    expect(foldCatalogHeader("كود المنتج")).toBe(foldCatalogHeader("كود ألمنتج"));
  });
});
