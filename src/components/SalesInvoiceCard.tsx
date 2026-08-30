import type { CSSProperties } from "react";
import { loadCompanyProfile } from "@/lib/companyProfileStorage";
import { loadCatalog, type CatalogProduct } from "@/lib/productCatalogStorage";
import { loadInventory } from "@/lib/inventoryStorage";
import { loadActivityBranches } from "@/lib/activityBranchesStorage";
import { createLastCustomerSaleFinder, type LastCustomerSale } from "@/lib/lastCustomerPrice";

export type InvoiceCardItem = {
  name: string;
  qty: number;
  unit: string;
  price: number | string;
  total: number | string;
  category?: string;
  serial?: string;
  /** كود المنتج / كود المخزن */
  sku?: string;
  /** ملاحظة السطر */
  note?: string;
};

export type InvoiceCardData = {
  id: string;
  customer: string;
  type?: string;
  date: string;
  status?: string;
  salesperson?: string;
  phone?: string;
  address?: string;
  /** رقم العميل (كود الحساب) */
  customerId?: string;
  /** الفرع */
  branch?: string;
  /** المخزن */
  warehouse?: string;
  /** تاريخ الاستحقاق */
  dueDate?: string;
  /** طريقة الدفع */
  paymentMethod?: string;
  /** الصنف الرئيسي / الفرعي من أول منتج */
  categoryMain?: string;
  category1?: string;
  category2?: string;
  brand?: string;
  originCountry?: string;
  subtotal?: number;
  discount?: number;
  discountPct?: number;
  tax?: number;
  /** المدفوع */
  paidAmount?: number;
  /** الآجل */
  creditAmount?: number;
  amount: string | number;
  statement?: string;
  invoiceItems?: InvoiceCardItem[];
};

function money(v: number | string | undefined): string {
  if (v === undefined || v === null || v === "") return "0";
  if (typeof v === "number") return Math.round(v).toLocaleString("ar-EG");
  const n = Number(String(v).replace(/,/g, ""));
  return Number.isFinite(n) ? Math.round(n).toLocaleString("ar-EG") : String(v);
}

/** لتحميل الشعار داخل نافذة الطباعة (about:blank) */
function absoluteAssetUrl(url?: string): string {
  if (!url) return "";
  if (url.startsWith("http://") || url.startsWith("https://") || url.startsWith("data:")) return url;
  if (typeof window === "undefined") return url;
  try {
    return new URL(url, window.location.origin).href;
  } catch {
    return url;
  }
}

export function splitCategoryPath(path?: string): { main: string; cat1: string; cat2: string } {
  const parts = String(path || "")
    .split("←")
    .map((s) => s.trim())
    .filter(Boolean);
  return { main: parts[0] || "", cat1: parts[1] || "", cat2: parts[2] || "" };
}

function statusLabel(status: string) {
  if (status === "paid") return "مدفوعة";
  if (status === "partial") return "مدفوعة جزئياً";
  if (status === "unpaid") return "غير مدفوعة";
  if (status === "returned" || status === "return") return "مرتجع";
  return status;
}

const DASH = "—";

function textOr(v?: string | number | null): string {
  const s = String(v ?? "").trim();
  return s || DASH;
}

/** اسم اليوم من تاريخ الفاتورة (يظهر في شريط الترويسة) */
export function dayName(date?: string): string {
  if (!date) return DASH;
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return DASH;
  try {
    return d.toLocaleDateString("ar-EG", { weekday: "long" });
  } catch {
    return DASH;
  }
}

/** بيانات المنتج الأول (المنتج المميز في ترويسة الفاتورة) */
export type FeaturedProduct = {
  item?: InvoiceCardItem;
  product?: CatalogProduct;
  code: string;
  warehouse: string;
  branch: string;
  unit: string;
  addedUnit: string;
  brand: string;
  origin: string;
  categoryMain: string;
  images: string[];
  note: string;
};

export function resolveFeaturedProduct(
  invoice: InvoiceCardData,
  item?: InvoiceCardItem
): FeaturedProduct {
  let product: CatalogProduct | undefined;
  let warehouse = invoice.warehouse || "";
  let branch = invoice.branch || "";

  if (item) {
    try {
      const sku = String(item.sku || "").trim().toLowerCase();
      const name = String(item.name || "").trim().toLowerCase();
      product = loadCatalog([]).find((p) => {
        const keys = [p.id, p.sku, p.warehouseSku]
          .filter(Boolean)
          .map((x) => String(x).toLowerCase());
        if (sku && keys.includes(sku)) return true;
        return Boolean(name) && String(p.nameAr || "").toLowerCase() === name;
      });
    } catch {
      /* ignore */
    }
    if (!warehouse) {
      try {
        const sku = String(item.sku || product?.warehouseSku || product?.sku || "")
          .trim()
          .toLowerCase();
        const name = String(item.name || "").trim().toLowerCase();
        const row = loadInventory([]).find((i) => {
          const keys = [i.id, i.productCode].filter(Boolean).map((x) => String(x).toLowerCase());
          if (sku && keys.includes(sku)) return true;
          return Boolean(name) && String(i.name || "").toLowerCase() === name;
        });
        warehouse = row?.warehouseName || "";
      } catch {
        /* ignore */
      }
    }
  }

  if (!branch) {
    try {
      const branches = loadActivityBranches();
      const wanted = product?.branchIds?.[0];
      branch =
        (wanted ? branches.find((b) => b.id === wanted)?.name : undefined) ||
        branches.find((b) => b.isActive)?.name ||
        "";
    } catch {
      /* ignore */
    }
  }

  return {
    item,
    product,
    code: item?.sku || product?.warehouseSku || product?.sku || product?.id || "",
    warehouse,
    branch,
    unit: item?.unit || product?.preferredUnit || product?.unitPiece || "",
    addedUnit: product?.relatedUnit || product?.unitInner || "",
    brand: invoice.brand || product?.brandPath || product?.brand || "",
    origin: invoice.originCountry || product?.originCountry || "",
    categoryMain: invoice.categoryMain || product?.categoryPath || item?.category || "",
    images: [product?.imageUrl, product?.imageUrl2]
      .map((u) => absoluteAssetUrl(u))
      .filter(Boolean) as string[],
    note: item?.note || item?.serial || invoice.statement || "",
  };
}

/** بطاقة فاتورة البيع للمعاينة والطباعة */
export function SalesInvoiceCard({
  invoice,
  printable = false,
}: {
  invoice: InvoiceCardData;
  printable?: boolean;
}) {
  if (printable) {
    return <PrintableInvoice invoice={invoice} />;
  }
  return <ScreenInvoice invoice={invoice} />;
}

function PrintableInvoice({ invoice }: { invoice: InvoiceCardData }) {
  const company = loadCompanyProfile();
  const items = invoice.invoiceItems || [];
  const totalNum =
    typeof invoice.amount === "number"
      ? invoice.amount
      : Number(String(invoice.amount).replace(/,/g, "")) || 0;
  const subtotal =
    invoice.subtotal !== undefined
      ? Number(invoice.subtotal) || 0
      : items.reduce((s, it) => {
          const t =
            typeof it.total === "number"
              ? it.total
              : Number(String(it.total).replace(/,/g, "")) || 0;
          return s + t;
        }, 0) || totalNum;
  const discount = Number(invoice.discount) || 0;
  const paid = Number(invoice.paidAmount) || 0;
  const credit =
    invoice.creditAmount !== undefined
      ? Number(invoice.creditAmount) || 0
      : Math.max(0, totalNum - paid);

  const ink = "#0f2744";
  const muted = "#5a6578";
  const line = "#d5dbe6";
  const soft = "#f3f5f8";
  const bandGrey = "#e6e9ef";
  const bandGreySoft = "#f7f8fb";

  const featured = resolveFeaturedProduct(invoice, items[0]);
  let lastSale: LastCustomerSale | null = null;
  if (items[0]) {
    try {
      lastSale = createLastCustomerSaleFinder({
        customerId: invoice.customerId,
        customerName: invoice.customer,
        excludeInvoiceId: invoice.id,
      })({
        productId: featured.product?.id,
        sku: items[0].sku,
        name: items[0].name,
      });
    } catch {
      lastSale = null;
    }
  }

  const featuredPrice = items[0] ? money(items[0].price) : DASH;
  const featuredTotal = items[0] ? money(items[0].total) : DASH;

  const bandLabelStyle: CSSProperties = {
    background: bandGrey,
    fontWeight: 800,
    padding: "7px 10px",
    border: `1px solid ${line}`,
    whiteSpace: "nowrap",
    textAlign: "right",
    color: ink,
  };
  const bandValueStyle: CSSProperties = {
    background: bandGreySoft,
    fontWeight: 700,
    padding: "7px 10px",
    border: `1px solid ${line}`,
    textAlign: "center",
    color: ink,
  };
  const sideLabelStyle: CSSProperties = {
    fontSize: 10.5,
    fontWeight: 800,
    color: muted,
    padding: "6px 8px",
    border: `1px solid ${line}`,
    background: soft,
    whiteSpace: "nowrap",
  };
  const sideValueStyle: CSSProperties = {
    fontSize: 11.5,
    fontWeight: 700,
    color: ink,
    padding: "6px 8px",
    border: `1px solid ${line}`,
  };
  /** أسطر الجدول مع تكملة فراغات حتى 8 أسطر مثل النموذج الورقي */
  const tableRows: (InvoiceCardItem | null)[] = [
    ...items,
    ...Array.from({ length: Math.max(0, 8 - items.length) }, () => null),
  ];

  return (
    <div
      className="invoice-print-root"
      dir="rtl"
      style={{
        maxWidth: 794,
        margin: "0 auto",
        fontFamily: "'Cairo', 'Segoe UI', Tahoma, sans-serif",
        color: ink,
        background: "#fff",
        fontSize: 13,
        lineHeight: 1.55,
      }}
    >
      {/* شريط علوي */}
      <div
        style={{
          height: 6,
          background: `linear-gradient(90deg, ${ink} 0%, #2a4a6e 55%, #c9a227 100%)`,
          borderRadius: "2px 2px 0 0",
        }}
      />

      {/* ترويسة الشركة */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          gap: 20,
          padding: "22px 28px 18px",
          borderBottom: `1px solid ${line}`,
        }}
      >
        <div style={{ display: "flex", gap: 14, alignItems: "center", minWidth: 0 }}>
          {company.logoUrl ? (
            <img
              src={absoluteAssetUrl(company.logoUrl)}
              alt=""
              style={{
                width: 64,
                height: 64,
                objectFit: "contain",
                borderRadius: 8,
                border: `1px solid ${line}`,
                background: soft,
                flexShrink: 0,
              }}
            />
          ) : null}
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 22, fontWeight: 800, letterSpacing: "-0.02em", color: ink }}>
              {company.nameAr}
            </div>
            {company.nameEn ? (
              <div style={{ fontSize: 12, color: muted, fontWeight: 600, marginTop: 2 }} dir="ltr">
                {company.nameEn}
              </div>
            ) : null}
            <div style={{ fontSize: 11, color: muted, marginTop: 8, lineHeight: 1.7 }}>
              {company.address ? <div>{company.address}</div> : null}
              <div>
                {company.phone ? <span>☎ {company.phone}</span> : null}
                {company.email ? (
                  <span style={{ marginInlineStart: 12 }} dir="ltr">
                    ✉ {company.email}
                  </span>
                ) : null}
              </div>
              {company.taxNumber ? <div>الرقم الضريبي: {company.taxNumber}</div> : null}
            </div>
          </div>
        </div>

        <div style={{ textAlign: "left", flexShrink: 0 }}>
          <div
            style={{
              display: "inline-block",
              background: ink,
              color: "#fff",
              fontWeight: 800,
              fontSize: 15,
              padding: "8px 16px",
              borderRadius: 6,
              letterSpacing: "0.04em",
            }}
          >
            فاتورة بيع
          </div>
          <div style={{ marginTop: 12, fontSize: 12, color: muted }}>
            <div>
              رقم الفاتورة:{" "}
              <strong style={{ color: ink, fontSize: 14 }} dir="ltr">
                {invoice.id}
              </strong>
            </div>
            <div style={{ marginTop: 4 }}>
              التاريخ: <strong style={{ color: ink }}>{invoice.date}</strong>
            </div>
            {invoice.status ? (
              <div style={{ marginTop: 4 }}>
                الحالة: <strong style={{ color: ink }}>{statusLabel(invoice.status)}</strong>
              </div>
            ) : null}
          </div>
        </div>
      </div>

      {/* شريط الترويسة: رقم العميل / رقم الفاتورة / التاريخ — ثم الفرع / اليوم */}
      <div style={{ padding: "14px 28px 0" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
          <tbody>
            <tr>
              <td style={{ ...bandLabelStyle, width: "13%" }}>رقم العميل</td>
              <td style={{ ...bandValueStyle, width: "20%" }} dir="ltr">
                {textOr(invoice.customerId)}
              </td>
              <td style={{ ...bandLabelStyle, width: "13%" }}>رقم الفاتورة</td>
              <td style={{ ...bandValueStyle, width: "21%" }} dir="ltr">
                {textOr(invoice.id)}
              </td>
              <td style={{ ...bandLabelStyle, width: "13%" }}>التاريخ</td>
              <td style={{ ...bandValueStyle, width: "20%" }} dir="ltr">
                {textOr(invoice.date)}
              </td>
            </tr>
            <tr>
              <td style={bandLabelStyle}>الفرع</td>
              <td style={bandValueStyle} colSpan={3}>
                {textOr(featured.branch)}
              </td>
              <td style={bandLabelStyle}>اليوم</td>
              <td style={bandValueStyle}>{dayName(invoice.date)}</td>
            </tr>
          </tbody>
        </table>
      </div>

      {/* بيانات المنتج الأول: عمود التسميات + شبكة التفاصيل + لوحة الصور */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "minmax(150px, 1.1fr) 2.4fr minmax(150px, 1.3fr)",
          gap: 8,
          padding: "10px 28px 0",
          alignItems: "stretch",
        }}
      >
        {/* عمود التسميات الرأسي (يمين) */}
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <tbody>
            {[
              { label: "اسم المنتج", value: textOr(featured.item?.name), bg: soft },
              { label: "كود المنتج", value: textOr(featured.code), bg: soft },
              { label: "سعر", value: `${featuredPrice} ج.م`, bg: bandGrey },
              {
                label: "الخصم",
                value: discount > 0 ? `− ${money(discount)} ج.م` : "0 ج.م",
                bg: bandGrey,
              },
              { label: "المخزن", value: textOr(featured.warehouse), bg: soft },
            ].map((r) => (
              <tr key={r.label}>
                <td style={{ ...sideLabelStyle, background: r.bg, width: "45%" }}>{r.label}</td>
                <td style={sideValueStyle}>{r.value}</td>
              </tr>
            ))}
          </tbody>
        </table>

        {/* شبكة تفاصيل المنتج */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(4, 1fr)",
            gap: 6,
          }}
        >
          <MiniCell label="سعر" value={`${featuredPrice} ج.م`} ink={ink} muted={muted} line={line} />
          <MiniCell
            label="أخر فاتوره"
            value={lastSale ? `${money(lastSale.price)} ج.م` : DASH}
            ink={ink}
            muted={muted}
            line={line}
          />
          <MiniCell
            label="التاريخ - الكل"
            value={lastSale ? lastSale.date : DASH}
            ink={ink}
            muted={muted}
            line={line}
          />
          <MiniCell
            label="أصناف رئيسي"
            value={textOr(featured.categoryMain)}
            ink={ink}
            muted={muted}
            line={line}
          />

          <MiniCell
            label="الكمية"
            value={textOr(featured.item?.qty)}
            ink={ink}
            muted={muted}
            line={line}
          />
          <MiniCell label="الاجمالي" value={`${featuredTotal} ج.م`} ink={ink} muted={muted} line={line} />
          <MiniCell
            label="علامه تجاريه"
            value={textOr(featured.brand)}
            ink={ink}
            muted={muted}
            line={line}
          />
          <MiniCell
            label="اللجنه المنتجه"
            value={textOr(featured.origin)}
            ink={ink}
            muted={muted}
            line={line}
          />

          <MiniCell label="ملاحظه" value={textOr(featured.note)} ink={ink} muted={muted} line={line} />
          <MiniCell label="الوحدة" value={textOr(featured.unit)} ink={ink} muted={muted} line={line} />
          <MiniCell
            label="الوحدة المضافه"
            value={textOr(featured.addedUnit)}
            ink={ink}
            muted={muted}
            line={line}
          />
          <MiniCell
            label="نوع البيع"
            value={textOr(invoice.type)}
            ink={ink}
            muted={muted}
            line={line}
          />
        </div>

        {/* لوحة صور المنتج */}
        <div
          style={{
            border: `1px solid ${line}`,
            borderRadius: 6,
            background: soft,
            padding: "8px 10px",
            display: "flex",
            flexDirection: "column",
            gap: 6,
          }}
        >
          <div style={{ fontSize: 10.5, fontWeight: 800, color: muted }}>
            صور المنتج و اسم المنتج
          </div>
          {featured.images.length ? (
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {featured.images.map((src) => (
                <img
                  key={src}
                  src={src}
                  alt=""
                  style={{
                    width: 64,
                    height: 64,
                    objectFit: "contain",
                    border: `1px solid ${line}`,
                    borderRadius: 4,
                    background: "#fff",
                  }}
                />
              ))}
            </div>
          ) : (
            <div style={{ fontSize: 10.5, color: muted }}>لا توجد صور مرفقة</div>
          )}
          <div style={{ fontSize: 12, fontWeight: 800, color: ink, marginTop: "auto" }}>
            {textOr(featured.item?.name)}
          </div>
          {featured.code ? (
            <div style={{ fontSize: 10.5, color: muted }} dir="ltr">
              {featured.code}
            </div>
          ) : null}
        </div>
      </div>

      {/* بيانات العميل والبيع */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "1.2fr 1fr",
          gap: 16,
          padding: "14px 28px 18px",
        }}
      >
        <div
          style={{
            border: `1px solid ${line}`,
            borderRadius: 8,
            padding: "14px 16px",
            background: soft,
          }}
        >
          <div
            style={{
              fontSize: 10,
              fontWeight: 800,
              color: muted,
              letterSpacing: "0.08em",
              marginBottom: 8,
              textTransform: "uppercase",
            }}
          >
            العميل
          </div>
          <div style={{ fontSize: 16, fontWeight: 800, marginBottom: 6 }}>{invoice.customer}</div>
          {invoice.customerId ? (
            <div style={{ fontSize: 12, color: muted }}>
              رقم العميل: <strong style={{ color: ink }}>{invoice.customerId}</strong>
            </div>
          ) : null}
          {invoice.phone ? (
            <div style={{ fontSize: 12, color: muted }}>الهاتف: {invoice.phone}</div>
          ) : null}
          {invoice.address ? (
            <div style={{ fontSize: 12, color: muted }}>العنوان: {invoice.address}</div>
          ) : null}
          {invoice.salesperson ? (
            <div style={{ fontSize: 12, color: muted, marginTop: 4 }}>
              البائع: <strong style={{ color: ink }}>{invoice.salesperson}</strong>
            </div>
          ) : null}
        </div>

        <div
          style={{
            border: `1px solid ${line}`,
            borderRadius: 8,
            padding: "14px 16px",
          }}
        >
          <div
            style={{
              fontSize: 10,
              fontWeight: 800,
              color: muted,
              letterSpacing: "0.08em",
              marginBottom: 8,
            }}
          >
            تفاصيل البيع
          </div>
          <MetaRow label="نوع البيع" value={invoice.type || DASH} ink={ink} muted={muted} />
          <MetaRow label="الفرع" value={featured.branch || DASH} ink={ink} muted={muted} />
          <MetaRow label="المخزن" value={featured.warehouse || DASH} ink={ink} muted={muted} />
          <MetaRow
            label="طريقة الدفع"
            value={invoice.paymentMethod || (credit > 0 ? "آجل" : "نقدي")}
            ink={ink}
            muted={muted}
          />
          {invoice.dueDate ? (
            <MetaRow label="تاريخ الاستحقاق" value={invoice.dueDate} ink={ink} muted={muted} />
          ) : null}
          <MetaRow label="الصنف الرئيسي" value={invoice.categoryMain || DASH} ink={ink} muted={muted} />
          <MetaRow
            label="التصنيف"
            value={[invoice.category1, invoice.category2].filter(Boolean).join(" / ") || DASH}
            ink={ink}
            muted={muted}
          />
          <MetaRow label="العلامة" value={invoice.brand || DASH} ink={ink} muted={muted} />
          <MetaRow label="بلد المنشأ" value={invoice.originCountry || DASH} ink={ink} muted={muted} />
        </div>
      </div>

      {/* جدول الأصناف */}
      <div style={{ padding: "0 28px 8px" }}>
        <table
          style={{
            width: "100%",
            borderCollapse: "collapse",
            fontSize: 12.5,
            border: `1px solid ${line}`,
            borderRadius: 8,
            overflow: "hidden",
          }}
        >
          <thead>
            <tr style={{ background: ink, color: "#fff" }}>
              {[
                { h: "مسلسل", w: "48px", a: "center" as const },
                { h: "اسم الصنف", w: "auto", a: "right" as const },
                { h: "الوحدة", w: "64px", a: "center" as const },
                { h: "الكميه", w: "58px", a: "center" as const },
                { h: "السعر", w: "84px", a: "left" as const },
                { h: "الاجمالي", w: "94px", a: "left" as const },
                { h: "الملاحظات", w: "150px", a: "right" as const },
              ].map((col) => (
                <th
                  key={col.h}
                  style={{
                    padding: "11px 10px",
                    fontWeight: 700,
                    textAlign: col.a,
                    width: col.w === "auto" ? undefined : col.w,
                    color: "#fff",
                    border: "none",
                  }}
                >
                  {col.h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {tableRows.map((item, i) => (
              <tr
                key={i}
                style={{
                  background: i % 2 === 0 ? "#fff" : soft,
                  borderBottom: `1px solid ${line}`,
                }}
              >
                <td
                  style={{
                    padding: "9px 8px",
                    textAlign: "center",
                    color: muted,
                    fontWeight: 600,
                  }}
                >
                  {i + 1}
                </td>
                <td style={{ padding: "9px 12px", fontWeight: 700, minHeight: 20 }}>
                  {item ? (
                    <>
                      <div>{item.name}</div>
                      {item.sku ? (
                        <div
                          style={{ fontSize: 10, color: muted, fontWeight: 500, marginTop: 2 }}
                          dir="ltr"
                        >
                          {item.sku}
                        </div>
                      ) : null}
                      {item.category ? (
                        <div style={{ fontSize: 10, color: muted, fontWeight: 500 }}>
                          {item.category}
                        </div>
                      ) : null}
                    </>
                  ) : (
                    "\u00A0"
                  )}
                </td>
                <td style={{ padding: "9px 8px", textAlign: "center" }}>{item?.unit || ""}</td>
                <td style={{ padding: "9px 8px", textAlign: "center", fontWeight: 700 }}>
                  {item ? item.qty : ""}
                </td>
                <td
                  style={{ padding: "9px 12px", textAlign: "left", fontVariantNumeric: "tabular-nums" }}
                  dir={item ? "ltr" : "rtl"}
                >
                  {item ? money(item.price) : ""}
                </td>
                <td
                  style={{
                    padding: "9px 12px",
                    textAlign: "left",
                    fontWeight: 800,
                    fontVariantNumeric: "tabular-nums",
                  }}
                  dir={item ? "ltr" : "rtl"}
                >
                  {item ? money(item.total) : ""}
                </td>
                <td style={{ padding: "9px 10px", fontSize: 11, color: muted }}>
                  {item ? item.note || (item.serial ? `سيريال: ${item.serial}` : "") : ""}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* الملخص + البيان */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "1.1fr 0.9fr",
          gap: 20,
          padding: "16px 28px 8px",
          alignItems: "start",
        }}
      >
        <div style={{ fontSize: 12, color: muted }}>
          {invoice.statement ? (
            <div
              style={{
                border: `1px solid ${line}`,
                borderRadius: 8,
                padding: "12px 14px",
                marginBottom: 12,
                background: soft,
              }}
            >
              <div style={{ fontWeight: 800, color: ink, marginBottom: 4, fontSize: 11 }}>البيان / ملاحظات</div>
              <div style={{ color: ink }}>{invoice.statement}</div>
            </div>
          ) : null}
          <div style={{ fontSize: 11, lineHeight: 1.8 }}>
            • الأسعار بالجنيه المصري (ج.م)
            <br />
            • يُرجى الاحتفاظ بهذه الفاتورة للمراجعة
            <br />• شكراً لتعاملكم معنا
          </div>
        </div>

        <div
          style={{
            border: `1px solid ${line}`,
            borderRadius: 8,
            overflow: "hidden",
          }}
        >
          <TotRow label="المجموع قبل الخصم" value={`${money(subtotal)} ج.م`} muted={muted} ink={ink} />
          <TotRow
            label={
              invoice.discountPct !== undefined && invoice.discountPct > 0
                ? `الخصم (${invoice.discountPct}%)`
                : "الخصم"
            }
            value={discount > 0 ? `− ${money(discount)} ج.م` : "0 ج.م"}
            muted={muted}
            ink={ink}
          />
          <TotRow label="الإجمالي" value={`${money(totalNum)} ج.م`} muted={muted} ink={ink} strong />
          <TotRow label="المدفوع" value={`${money(paid)} ج.م`} muted={muted} ink={ink} />
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              padding: "12px 14px",
              background: ink,
              color: "#fff",
              fontWeight: 800,
            }}
          >
            <span>الآجل / المتبقي</span>
            <span style={{ fontSize: 16 }} dir="ltr">
              {money(credit)} ج.م
            </span>
          </div>
        </div>
      </div>

      {/* توقيعات */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "1fr 1fr 1fr",
          gap: 24,
          padding: "28px 28px 18px",
          marginTop: 8,
        }}
      >
        {["توقيع العميل", "المستلم", "الختم / اعتماد الشركة"].map((label) => (
          <div key={label} style={{ textAlign: "center" }}>
            <div
              style={{
                borderTop: `1px solid ${ink}`,
                marginTop: 36,
                paddingTop: 8,
                fontSize: 11,
                fontWeight: 700,
                color: muted,
              }}
            >
              {label}
            </div>
          </div>
        ))}
      </div>

      {/* تذييل */}
      <div
        style={{
          marginTop: 4,
          padding: "12px 28px 18px",
          borderTop: `2px solid ${ink}`,
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          fontSize: 10,
          color: muted,
        }}
      >
        <span>
          {company.nameAr} © {new Date().getFullYear()}
        </span>
        <span dir="ltr">{company.nameEn || company.nameAr}</span>
      </div>
    </div>
  );
}

/** خلية صغيرة (تسمية + قيمة) داخل شبكة تفاصيل المنتج */
function MiniCell({
  label,
  value,
  ink,
  muted,
  line,
  bg,
}: {
  label: string;
  value: string;
  ink: string;
  muted: string;
  line: string;
  bg?: string;
}) {
  return (
    <div
      style={{
        border: `1px solid ${line}`,
        borderRadius: 5,
        background: bg || "#fff",
        padding: "5px 8px",
        minHeight: 40,
      }}
    >
      <div style={{ fontSize: 9.5, fontWeight: 800, color: muted, lineHeight: 1.4 }}>{label}</div>
      <div
        style={{
          fontSize: 11.5,
          fontWeight: 700,
          color: ink,
          lineHeight: 1.4,
          wordBreak: "break-word",
        }}
      >
        {value}
      </div>
    </div>
  );
}

function MetaRow({
  label,
  value,
  ink,
  muted,
}: {
  label: string;
  value: string;
  ink: string;
  muted: string;
}) {
  return (
    <div
      style={{
        display: "flex",
        justifyContent: "space-between",
        gap: 10,
        fontSize: 12,
        marginBottom: 5,
      }}
    >
      <span style={{ color: muted }}>{label}</span>
      <span style={{ fontWeight: 700, color: ink, textAlign: "left" }}>{value}</span>
    </div>
  );
}

function TotRow({
  label,
  value,
  muted,
  ink,
  strong,
}: {
  label: string;
  value: string;
  muted: string;
  ink: string;
  strong?: boolean;
}) {
  return (
    <div
      style={{
        display: "flex",
        justifyContent: "space-between",
        gap: 12,
        padding: "9px 14px",
        borderBottom: "1px solid #e8ecf2",
        fontSize: strong ? 14 : 12,
        fontWeight: strong ? 800 : 600,
        color: ink,
        background: strong ? "#eef2f7" : "#fff",
      }}
    >
      <span style={{ color: strong ? ink : muted, fontWeight: strong ? 800 : 600 }}>{label}</span>
      <span dir="ltr">{value}</span>
    </div>
  );
}

/** معاينة على الشاشة (نفس محتوى الفاتورة بشكل مبسّط) */
function ScreenInvoice({ invoice }: { invoice: InvoiceCardData }) {
  const company = loadCompanyProfile();
  const items = invoice.invoiceItems || [];
  const totalNum =
    typeof invoice.amount === "number"
      ? invoice.amount
      : Number(String(invoice.amount).replace(/,/g, "")) || 0;
  const paid = Number(invoice.paidAmount) || 0;
  const credit =
    invoice.creditAmount !== undefined
      ? Number(invoice.creditAmount) || 0
      : Math.max(0, totalNum - paid);

  const box: CSSProperties = {
    border: "1px solid #cfd3dc",
    borderRadius: 12,
    padding: 14,
    background: "#fff",
  };

  return (
    <div className="space-y-3" dir="rtl">
      <div className="rounded-xl border bg-muted/20 p-4 flex items-center gap-3">
        {company.logoUrl ? (
          <img src={company.logoUrl} alt="" className="h-12 w-12 object-contain rounded border bg-background" />
        ) : null}
        <div>
          <div className="font-bold text-base">{company.nameAr}</div>
          <div className="text-xs text-muted-foreground">
            {company.phone} · {company.address}
          </div>
        </div>
        <div className="mr-auto text-left">
          <div className="text-xs text-muted-foreground">فاتورة بيع</div>
          <div className="font-bold font-mono" dir="ltr">
            {invoice.id}
          </div>
        </div>
      </div>

      <div className="grid sm:grid-cols-2 gap-3">
        <div className="rounded-xl border bg-muted/20 p-4 space-y-2" style={box}>
          <div className="text-xs font-semibold text-muted-foreground mb-1">بيانات الفاتورة</div>
          <Field label="اسم العميل" value={invoice.customer} />
          <Field label="رقم الفاتورة" value={invoice.id} bold />
          <Field label="التاريخ" value={invoice.date} />
          {invoice.type ? <Field label="نوع البيع" value={invoice.type} /> : null}
          {invoice.salesperson ? <Field label="البائع" value={invoice.salesperson} /> : null}
        </div>
        <div className="rounded-xl border bg-muted/20 p-4 space-y-2" style={box}>
          <div className="text-xs font-semibold text-muted-foreground mb-1">بيانات الصنف</div>
          <Field label="الصنف الرئيسي" value={invoice.categoryMain || "—"} />
          <Field label="الصنف 1" value={invoice.category1 || "—"} />
          <Field label="الصنف 2" value={invoice.category2 || "—"} />
          <Field label="بلد المنشأ" value={invoice.originCountry || "—"} />
          <Field label="العلامة التجارية" value={invoice.brand || "—"} />
        </div>
      </div>

      <div className="rounded-xl border overflow-hidden">
        <div className="px-4 py-2 border-b bg-muted/40 text-sm font-semibold">الأصناف</div>
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-muted/30">
              {["#", "المنتج", "الوحدة", "الكمية", "السعر", "الإجمالي"].map((h) => (
                <th key={h} className="px-3 py-2.5 text-right font-bold">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {items.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-3 py-6 text-center text-muted-foreground">
                  لا توجد أصناف
                </td>
              </tr>
            ) : (
              items.map((item, i) => (
                <tr key={i} className="border-t">
                  <td className="px-3 py-2 text-muted-foreground">{i + 1}</td>
                  <td className="px-3 py-2 font-medium">{item.name}</td>
                  <td className="px-3 py-2">{item.unit}</td>
                  <td className="px-3 py-2">{item.qty}</td>
                  <td className="px-3 py-2">{money(item.price)}</td>
                  <td className="px-3 py-2 font-semibold">{money(item.total)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="rounded-xl border p-4 grid sm:grid-cols-2 lg:grid-cols-4 gap-3 bg-muted/15">
        <Summary label="الإجمالي" value={`${money(invoice.amount)} ج.م`} highlight />
        <Summary
          label="نسبة الخصم"
          value={
            invoice.discountPct !== undefined
              ? `${invoice.discountPct}%${invoice.discount ? ` (− ${money(invoice.discount)})` : ""}`
              : invoice.discount
                ? `− ${money(invoice.discount)} ج.م`
                : "0%"
          }
        />
        <Summary label="المدفوع" value={`${money(paid)} ج.م`} />
        <Summary label="الآجل" value={`${money(credit)} ج.م`} />
      </div>

      {(invoice.statement || invoice.status) && (
        <div className="rounded-xl border p-3 text-sm space-y-1 text-muted-foreground">
          {invoice.status ? (
            <div>
              الحالة: <strong className="text-foreground">{statusLabel(invoice.status)}</strong>
            </div>
          ) : null}
          {invoice.statement ? <div>البيان: {invoice.statement}</div> : null}
        </div>
      )}
    </div>
  );
}

function Field({
  label,
  value,
  bold,
}: {
  label: string;
  value: string;
  bold?: boolean;
}) {
  return (
    <div className="flex justify-between gap-3 text-sm">
      <span className="text-muted-foreground shrink-0">{label}</span>
      <span className={`text-left ${bold ? "font-bold" : "font-semibold"}`}>{value}</span>
    </div>
  );
}

function Summary({
  label,
  value,
  highlight,
}: {
  label: string;
  value: string;
  highlight?: boolean;
}) {
  return (
    <div className={`rounded-lg border px-3 py-2.5 bg-background ${highlight ? "border-foreground" : ""}`}>
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className={`mt-1 font-bold ${highlight ? "text-lg" : "text-base"}`}>{value}</div>
    </div>
  );
}
