(async () => {
  const unitsMod = await import("/src/lib/productMetaStorage.ts");
  const supMod = await import("/src/lib/suppliersStorage.ts");
  const catMod = await import("/src/lib/productCatalogStorage.ts");
  const barcodeMod = await import("/src/lib/activityBranchesStorage.ts");
  const cloudMod = await import("/src/lib/cloudSync.ts");
  const mergeMod = await import("/src/lib/cloudSyncMerge.ts");

  const {
    loadUnits,
    saveUnits,
    loadBrands,
    saveBrands,
    metaId,
  } = unitsMod;
  const { loadSuppliers, saveSuppliers } = supMod;
  const {
    loadCatalog,
    upsertCatalogProduct,
    nextCatalogId,
    withSupplierLinks,
    resolveSaleUnits,
  } = catMod;
  const { generateNumericBarcode } = barcodeMod;
  const { unmarkTombstoneIds } = mergeMod;

  const fold = (v) =>
    String(v || "")
      .trim()
      .toLowerCase()
      .replace(/[أإآٱ]/g, "ا")
      .replace(/ة/g, "ه")
      .replace(/\s+/g, " ");

  function deadIds(storageKey) {
    try {
      const map = JSON.parse(localStorage.getItem("erp_sync_tombstones_v1") || "{}");
      return Object.keys((map && map[storageKey]) || {});
    } catch {
      return [];
    }
  }

  function nextFreeSupplierId(rows) {
    const dead = new Set(deadIds("erp_suppliers_v1").map((id) => String(id).toUpperCase()));
    const used = new Set(rows.map((s) => String(s.id || "").toUpperCase()));
    let n = 1;
    while (n < 10000) {
      const id = `SUP-${String(n).padStart(3, "0")}`;
      if (!dead.has(id) && !used.has(id)) return id;
      n += 1;
    }
    return `SUP-${Date.now()}`;
  }

  function ensureUnit(name, shortName, piecesPerUnit) {
    const all = loadUnits([]);
    const hit = all.find((u) => fold(u.name) === fold(name));
    if (hit) {
      unmarkTombstoneIds("erp_product_units_v1", [hit.id]);
      return hit;
    }
    const unit = {
      id: metaId("U"),
      name,
      shortName: shortName || name,
      piecesPerUnit: Math.max(1, piecesPerUnit || 1),
    };
    unmarkTombstoneIds("erp_product_units_v1", [unit.id]);
    saveUnits([...all, unit]);
    return loadUnits([]).find((u) => u.id === unit.id || fold(u.name) === fold(name)) || unit;
  }

  function parseSetParts(raw) {
    const t = String(raw || "").replace(/\s+/g, " ").trim();
    if (!t) return [];
    const m = t.match(/^(.+?)\s+(امامى|أمامي)\s+(.+?)\s+(خلفى|خلفي)$/);
    if (m) return [`${m[1].trim()} ${m[2]}`, `${m[3].trim()} ${m[4]}`];
    const words = t.split(" ");
    if (words.length >= 4 && words.length % 2 === 0) {
      const mid = words.length / 2;
      return [words.slice(0, mid).join(" "), words.slice(mid).join(" ")];
    }
    return [t];
  }

  const rows = [
    {
      nameAr: "جنزير 114 صينى",
      nameEn: "CHAIN 114",
      supplier: "ونج",
      supplierProductName: "CHAIN 114   HEBEI (PAY ATTENTION TO PRESS POINT)  BOOSTER",
      description: "链条 114，要红星 正宗",
      productCode: "TG-CN-01 114 BS",
      smallestName: "قطعة",
      smallestPieces: 1,
      split: false,
      setRaw: "",
      mid: null,
      cartonRaw: "50 ق كرتونه",
      cartonPieces: 50,
    },
    {
      nameAr: "جوز رفرف 26 اسبور",
      nameEn: 'MUDGUARD SLR 26"',
      supplier: "ونج",
      supplierProductName: 'MUDGUARD SLR 26"',
      description: "泥瓦 26” SLR",
      productCode: "TG-MG-17",
      smallestName: "جوز",
      smallestPieces: 2,
      split: true,
      setRaw: "رفرف امامى رفرف خلفى",
      mid: null,
      cartonRaw: "25 ج كرتونه",
      cartonPieces: 50,
    },
    {
      nameAr: "جوز طارة 12",
      nameEn: "STEEL RIM 12",
      supplier: "ونج",
      supplierProductName: 'STEEL RIM 12  HB-2       20 HOLE',
      description: '钢圈 HUB-2 12"  20H',
      productCode: 'HUB-2 12" 20H',
      smallestName: "جوز",
      smallestPieces: 2,
      split: true,
      setRaw: "طاره امامى  طاره خلفى",
      mid: null,
      cartonRaw: "5 ج كرتونه",
      cartonPieces: 10,
    },
    {
      nameAr: "دسته اكس امامى",
      nameEn: "FRONT spindle",
      supplier: "",
      supplierProductName: "FRONT spindle UCP  5/16*130",
      description: "前天心 UCP 5/16*130",
      productCode: "TG-SPD-01 F",
      smallestName: "قطعة",
      smallestPieces: 1,
      split: false,
      setRaw: "",
      mid: { name: "دستة", pieces: 12 },
      cartonRaw: "240 ق كرتونه",
      cartonPieces: 240,
    },
    {
      nameAr: "سلك طارة 28  دبل *10",
      nameEn: "SPOKE 10G  308 MM",
      supplier: "",
      supplierProductName: "SPOKE 10G  308 MM  72PCS INTO 1 COLORFUL POLYBAG",
      description: "车条 10G  308 MM  72根一彩色塑料袋",
      productCode: "TG-SPK-01 10G-308 UCP",
      smallestName: "قطعة",
      smallestPieces: 1,
      split: true,
      setRaw: "سلك طاره صاموله طاره",
      mid: { name: "قاروصه", pieces: 144 },
      cartonRaw: "1440 ق كرتونه",
      cartonPieces: 1440,
    },
  ];

  const piece = ensureUnit("قطعة", "ق", 1);
  const pair = ensureUnit("جوز", "ج", 2);
  const dozen = ensureUnit("دستة", "دستة", 12);
  const qarusa = ensureUnit("قاروصه", "قاروصه", 144);
  const carton = ensureUnit("كرتونة", "كرت", 1);

  let brands = loadBrands([]);
  let brand = brands.find((b) => fold(b.name) === fold("بوستر"));
  if (!brand) {
    brand = { id: metaId("B"), name: "بوستر", children: [] };
    unmarkTombstoneIds("erp_product_brands_v2", [brand.id]);
    saveBrands([...brands, brand]);
    brands = loadBrands([]);
    brand = brands.find((b) => b.id === brand.id) || brand;
  } else {
    unmarkTombstoneIds("erp_product_brands_v2", [brand.id]);
    unmarkTombstoneIds("erp_product_brands_v1", [brand.id]);
  }

  const supplierUnitIds = [piece.id, pair.id, dozen.id, qarusa.id, carton.id];
  let suppliers = loadSuppliers([]);
  let supplier = suppliers.find((s) => fold(s.name) === fold("ونج"));
  if (!supplier) {
    supplier = {
      id: nextFreeSupplierId(suppliers),
      name: "ونج",
      codePrefix: "tg",
      country: "الصين",
      phone: "",
      currency: "USD",
      balance: "0",
      openingBalance: "0",
      status: "active",
      brandIds: [brand.id],
      unitIds: supplierUnitIds,
      nextProductSeq: 1,
      dealMethod: "credit",
      updatedAtMs: Date.now(),
    };
    unmarkTombstoneIds("erp_suppliers_v1", [supplier.id]);
    saveSuppliers([supplier, ...suppliers]);
  } else {
    unmarkTombstoneIds("erp_suppliers_v1", [supplier.id]);
    supplier = {
      ...supplier,
      codePrefix: supplier.codePrefix || "tg",
      brandIds: [...new Set([...(supplier.brandIds || []), brand.id])],
      unitIds: [...new Set([...(supplier.unitIds || []), ...supplierUnitIds])],
      updatedAtMs: Date.now(),
    };
    saveSuppliers(suppliers.map((s) => (s.id === supplier.id ? supplier : s)));
  }
  suppliers = loadSuppliers([]);
  supplier = suppliers.find((s) => fold(s.name) === fold("ونج")) || supplier;

  const unitNameToId = {
    قطعة: piece.id,
    جوز: pair.id,
    دستة: dozen.id,
    قاروصه: qarusa.id,
    كرتونة: carton.id,
  };

  const created = [];
  for (const row of rows) {
    const catalog = loadCatalog([]);
    const already = catalog.find((p) => fold(p.nameAr) === fold(row.nameAr));
    if (already) {
      created.push({ skipped: true, nameAr: row.nameAr, sku: already.sku, id: already.id });
      continue;
    }

    const setParts = parseSetParts(row.setRaw);
    const inners = setParts.map((unitName) => ({ unitName, qty: 1 }));
    const saleUnits = [
      {
        unitName: row.smallestName,
        piecesPerUnit: row.smallestPieces,
        innerUnits: row.split && row.smallestName !== "قطعة" && inners.length ? inners : undefined,
      },
    ];
    if (row.split && row.smallestName === "قطعة" && inners.length) {
      saleUnits.unshift({
        unitName: "طقم",
        piecesPerUnit: inners.length,
        innerUnits: inners,
      });
    }
    for (const part of setParts) {
      if (!saleUnits.some((u) => u.unitName === part)) {
        saleUnits.push({ unitName: part, piecesPerUnit: 1 });
      }
    }
    if (row.mid) {
      saleUnits.push({ unitName: row.mid.name, piecesPerUnit: row.mid.pieces });
    }
    saleUnits.push({ unitName: "كرتونة", piecesPerUnit: row.cartonPieces });

    const packKind = row.split || inners.length ? "set" : row.smallestName === "جوز" ? "pair" : "piece";
    const usedUnitIds = [...new Set(saleUnits.map((u) => unitNameToId[u.unitName]).filter(Boolean))];

    let sku;
    let links = [];
    if (row.supplier) {
      const live = loadSuppliers([]).find((s) => fold(s.name) === fold("ونج")) || supplier;
      const seq = Math.max(1, Number(live.nextProductSeq) || 1);
      sku = `tg${String(seq).padStart(4, "0")}`;
      const nextSuppliers = loadSuppliers([]).map((s) =>
        s.id === live.id
          ? { ...s, codePrefix: "tg", nextProductSeq: seq + 1, updatedAtMs: Date.now() }
          : s,
      );
      if (!nextSuppliers.some((s) => s.id === live.id)) {
        nextSuppliers.unshift({ ...live, codePrefix: "tg", nextProductSeq: seq + 1, updatedAtMs: Date.now() });
      }
      unmarkTombstoneIds("erp_suppliers_v1", [live.id]);
      saveSuppliers(nextSuppliers);
      supplier = nextSuppliers.find((s) => s.id === live.id) || live;
      links = [
        {
          supplierId: supplier.id,
          supplierName: supplier.name,
          codePrefix: "tg",
          productCode: row.productCode,
          supplierProductName: row.supplierProductName,
          originCountry: "الصين",
          primary: true,
          unitIds: usedUnitIds,
        },
      ];
    } else {
      const used = new Set(
        catalog.flatMap((p) => [p.sku, p.warehouseSku]).filter(Boolean).map((x) => fold(x)),
      );
      let n = 1;
      while (used.has(fold(`p${String(n).padStart(4, "0")}`))) n += 1;
      sku = `p${String(n).padStart(4, "0")}`;
    }

    const id = nextCatalogId(catalog);
    unmarkTombstoneIds("erp_product_catalog_v1", [id, sku]);

    let product = {
      id,
      nameAr: row.nameAr,
      nameEn: row.nameEn,
      sku,
      warehouseSku: sku,
      supplierCodes: [],
      barcodes: [generateNumericBarcode()],
      barcodeType: "code128",
      brand: brand.name,
      brandId: brand.id,
      brandPath: brand.name,
      brandNodeIds: [],
      brandLinks: [{ brandId: brand.id, brand: brand.name, brandPath: brand.name, brandNodeIds: [] }],
      originCountry: row.supplier ? "الصين" : undefined,
      unitPiece: packKind === "set" && saleUnits.some((u) => u.unitName === "طقم") ? "طقم" : row.smallestName,
      piecesPerUnit: packKind === "set" && saleUnits.some((u) => u.unitName === "طقم") ? inners.length : row.smallestPieces,
      preferredUnit: packKind === "set" && saleUnits.some((u) => u.unitName === "طقم") ? "طقم" : row.smallestName,
      saleUnits,
      packKind,
      allowSplitSale: row.split,
      setPieces: inners.length ? inners.length : undefined,
      description: row.description,
      cartonDetails: row.cartonRaw,
      piecesPerCarton: row.cartonPieces,
      saleMode: "final",
      productType: "single",
      showInSales: true,
      openingQty: 0,
      updatedAtMs: Date.now(),
    };
    if (links.length) product = withSupplierLinks(product, links);
    product.saleUnits = resolveSaleUnits(product);
    upsertCatalogProduct(product);
    created.push({
      skipped: false,
      nameAr: row.nameAr,
      sku,
      id,
      supplier: row.supplier || null,
      supplierId: row.supplier ? supplier.id : null,
      units: product.saleUnits.map((u) => `${u.unitName}=${u.piecesPerUnit}`),
      inners: inners.map((i) => i.unitName),
    });
  }

  if (typeof cloudMod.flushCloudSyncNow === "function") {
    await cloudMod.flushCloudSyncNow();
  }
  if (typeof cloudMod.pushAllLocalData === "function") {
    await cloudMod.pushAllLocalData();
  }

  const afterCatalog = loadCatalog([]);
  const afterSuppliers = loadSuppliers([]);
  return {
    created,
    persisted: {
      products: afterCatalog.map((p) => ({ nameAr: p.nameAr, sku: p.sku, id: p.id })),
      suppliers: afterSuppliers.map((s) => ({ id: s.id, name: s.name, codePrefix: s.codePrefix, nextProductSeq: s.nextProductSeq })),
      units: loadUnits([]).map((u) => u.name),
      brands: loadBrands([]).map((b) => b.name),
    },
  };
})()
