import type { CSSProperties } from "react";
import { loadCompanyProfile } from "@/lib/companyProfileStorage";
import type { PurchaseInvoiceRow, StoredPurchaseItem } from "@/lib/purchaseInvoicesStorage";
import {
  invoiceCurrencyTag,
  purchaseInvoiceMoneyView,
} from "@/lib/purchaseInvoicesStorage";
import { lineAmountFromPiecePrice } from "@/lib/unitPricing";

function money(v: number | string | undefined): string {
  if (v === undefined || v === null || v === "") return "0";
  if (typeof v === "number") return Math.round(v).toLocaleString("ar-EG");
  const n = Number(String(v).replace(/,/g, ""));
  return Number.isFinite(n) ? Math.round(n).toLocaleString("ar-EG") : String(v);
}

function moneyDec(v: number | string | undefined, digits = 2): string {
  if (v === undefined || v === null || v === "") return "0";
  const n = typeof v === "number" ? v : Number(String(v).replace(/,/g, ""));
  if (!Number.isFinite(n)) return String(v);
  return n.toLocaleString("ar-EG", {
    minimumFractionDigits: n % 1 === 0 ? 0 : Math.min(digits, 2),
    maximumFractionDigits: digits,
  });
}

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

function statusLabel(status: string) {
  if (status === "paid") return "مدفوعة";
  if (status === "partial") return "مدفوعة جزئياً";
  if (status === "unpaid") return "غير مدفوعة";
  if (status === "returned" || status === "return") return "مرتجع";
  return status;
}

function itemLocation(it: StoredPurchaseItem): string {
  return [it.warehouseName, it.roomName, it.bayName, it.columnName, it.shelfName]
    .map((s) => String(s || "").trim())
    .filter(Boolean)
    .join(" / ");
}

function lineTotal(it: StoredPurchaseItem): number {
  return lineAmountFromPiecePrice(
    Number(it.qty) || 0,
    Number(it.unitPrice) || 0,
    it.unit || it.unitPiece || "قطعة",
    it.saleUnits,
  );
}

export function PurchaseInvoiceCard({
  invoice,
  supplierNames,
  printable = false,
}: {
  invoice: PurchaseInvoiceRow;
  /** أسماء كل الموردين المشاركين (اختياري) */
  supplierNames?: string[];
  printable?: boolean;
}) {
  if (printable) {
    return <PrintablePurchaseInvoice invoice={invoice} supplierNames={supplierNames} />;
  }
  return <ScreenPurchaseInvoice invoice={invoice} supplierNames={supplierNames} />;
}

function PrintablePurchaseInvoice({
  invoice,
  supplierNames,
}: {
  invoice: PurchaseInvoiceRow;
  supplierNames?: string[];
}) {
  const company = loadCompanyProfile();
  const items = invoice.items || [];
  const moneyView = purchaseInvoiceMoneyView(invoice);
  const currency = moneyView.currency;
  const currencyTag = invoiceCurrencyTag(currency);
  const rate = moneyView.exchangeRate;
  const foreignTotal =
    moneyView.invoiceAmount || items.reduce((s, it) => s + lineTotal(it), 0);
  const egpTotal = moneyView.showFx ? moneyView.egpAmount : foreignTotal;
  const allSuppliers =
    supplierNames && supplierNames.length
      ? supplierNames
      : [invoice.supplier].filter(Boolean);

  const ink = "#0f2744";
  const muted = "#5a6578";
  const line = "#d5dbe6";
  const soft = "#f3f5f8";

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
      <div
        style={{
          height: 6,
          background: `linear-gradient(90deg, ${ink} 0%, #2a4a6e 55%, #c9a227 100%)`,
          borderRadius: "2px 2px 0 0",
        }}
      />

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
            فاتورة شراء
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
            <div style={{ marginTop: 4 }}>
              الاعتماد:{" "}
              <strong style={{ color: ink }}>
                {invoice.confirmed ? "معتمدة" : "غير معتمدة"}
              </strong>
            </div>
          </div>
        </div>
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "1.2fr 1fr",
          gap: 16,
          padding: "18px 28px",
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
            }}
          >
            المورد
          </div>
          <div style={{ fontSize: 16, fontWeight: 800, marginBottom: 6 }}>{invoice.supplier}</div>
          {allSuppliers.length > 1 ? (
            <div style={{ fontSize: 12, color: muted }}>
              موردو الأصناف: {allSuppliers.join(" · ")}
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
            تفاصيل الشراء
          </div>
          <MetaRow label="العملة" value={currency === "EGP" ? "جنيه مصري" : currency} ink={ink} muted={muted} />
          {moneyView.showFx ? (
            <MetaRow
              label="سعر الصرف"
              value={rate ? `${moneyDec(rate, 4)} ج.م لكل 1 ${currency}` : "—"}
              ink={ink}
              muted={muted}
            />
          ) : null}
          {moneyView.kind === "import" ? (
          <MetaRow label="نوع الشحن" value={invoice.shippingType || "—"} ink={ink} muted={muted} />
          ) : null}
        </div>
      </div>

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
                { h: "#", w: "36px", a: "center" as const },
                { h: "المنتج / البيان", w: "auto", a: "right" as const },
                { h: "الوحدة", w: "64px", a: "center" as const },
                { h: "الكمية", w: "58px", a: "center" as const },
                { h: "سعر الوحدة", w: "90px", a: "left" as const },
                { h: "الإجمالي", w: "100px", a: "left" as const },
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
            {items.length === 0 ? (
              <tr>
                <td colSpan={6} style={{ padding: 28, textAlign: "center", color: muted }}>
                  لا توجد أصناف
                </td>
              </tr>
            ) : (
              items.map((item, i) => {
                const loc = itemLocation(item);
                const total = lineTotal(item);
                return (
                  <tr
                    key={i}
                    style={{
                      background: i % 2 === 0 ? "#fff" : soft,
                      borderBottom: `1px solid ${line}`,
                    }}
                  >
                    <td
                      style={{
                        padding: "10px 8px",
                        textAlign: "center",
                        color: muted,
                        fontWeight: 600,
                      }}
                    >
                      {i + 1}
                    </td>
                    <td style={{ padding: "10px 12px", fontWeight: 700 }}>
                      <div>{item.name}</div>
                      {item.lineSupplierName && item.lineSupplierName !== invoice.supplier ? (
                        <div style={{ fontSize: 10, color: muted, fontWeight: 500, marginTop: 2 }}>
                          مورد السطر: {item.lineSupplierName}
                        </div>
                      ) : null}
                      {loc ? (
                        <div style={{ fontSize: 10, color: muted, fontWeight: 500, marginTop: 2 }}>
                          الموقع: {loc}
                        </div>
                      ) : null}
                    </td>
                    <td style={{ padding: "10px 8px", textAlign: "center" }}>
                      {item.unit || item.unitPiece || "—"}
                    </td>
                    <td style={{ padding: "10px 8px", textAlign: "center", fontWeight: 700 }}>
                      {item.qty}
                    </td>
                    <td
                      style={{
                        padding: "10px 12px",
                        textAlign: "left",
                        fontVariantNumeric: "tabular-nums",
                      }}
                      dir="ltr"
                    >
                      {moneyDec(item.unitPrice)} {currencyTag}
                    </td>
                    <td
                      style={{
                        padding: "10px 12px",
                        textAlign: "left",
                        fontWeight: 800,
                        fontVariantNumeric: "tabular-nums",
                      }}
                      dir="ltr"
                    >
                      {moneyDec(total)} {currencyTag}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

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
              <div style={{ fontWeight: 800, color: ink, marginBottom: 4, fontSize: 11 }}>
                البيان / ملاحظات
              </div>
              <div style={{ color: ink }}>{invoice.statement}</div>
            </div>
          ) : null}
          <div style={{ fontSize: 11, lineHeight: 1.8 }}>
            {moneyView.showFx
              ? `• أسعار الأصناف بـ ${currency} — حساب المورد والإجمالي المحاسبي بالجنيه المصري`
              : "• الأسعار والإجمالي بالجنيه المصري"}
            <br />
            • يُرجى الاحتفاظ بهذه الفاتورة للمراجعة
          </div>
        </div>

        <div
          style={{
            border: `1px solid ${line}`,
            borderRadius: 8,
            overflow: "hidden",
          }}
        >
          <TotRow
            label={moneyView.showFx ? `إجمالي الفاتورة (${currency})` : "إجمالي الفاتورة"}
            value={`${moneyDec(foreignTotal)} ${currencyTag}`}
            muted={muted}
            ink={ink}
          />
          {moneyView.showFx && rate ? (
            <TotRow
              label="سعر الصرف"
              value={`1 ${currency} = ${moneyDec(rate, 4)} ج.م`}
              muted={muted}
              ink={ink}
            />
          ) : null}
          {moneyView.showFx ? (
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
            <span>الإجمالي بالجنيه</span>
            <span style={{ fontSize: 16 }} dir="ltr">
              {money(egpTotal)} ج.م
            </span>
          </div>
          ) : (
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
            <span>الإجمالي</span>
            <span style={{ fontSize: 16 }} dir="ltr">
              {money(foreignTotal)} ج.م
            </span>
          </div>
          )}
        </div>
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "1fr 1fr 1fr",
          gap: 24,
          padding: "28px 28px 18px",
          marginTop: 8,
        }}
      >
        {["توقيع المستلم", "المراجع", "الختم / اعتماد الشركة"].map((label) => (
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
}: {
  label: string;
  value: string;
  muted: string;
  ink: string;
}) {
  return (
    <div
      style={{
        display: "flex",
        justifyContent: "space-between",
        gap: 12,
        padding: "9px 14px",
        borderBottom: "1px solid #e8ecf2",
        fontSize: 12,
        fontWeight: 600,
        color: ink,
        background: "#fff",
      }}
    >
      <span style={{ color: muted, fontWeight: 600 }}>{label}</span>
      <span dir="ltr">{value}</span>
    </div>
  );
}

function ScreenPurchaseInvoice({
  invoice,
  supplierNames,
}: {
  invoice: PurchaseInvoiceRow;
  supplierNames?: string[];
}) {
  const company = loadCompanyProfile();
  const items = invoice.items || [];
  const moneyView = purchaseInvoiceMoneyView(invoice);
  const currency = moneyView.currency;
  const currencyTag = invoiceCurrencyTag(currency);
  const allSuppliers =
    supplierNames && supplierNames.length
      ? supplierNames
      : [invoice.supplier].filter(Boolean);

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
          <img
            src={company.logoUrl}
            alt=""
            className="h-12 w-12 object-contain rounded border bg-background"
          />
        ) : null}
        <div>
          <div className="font-bold text-base">{company.nameAr}</div>
          <div className="text-xs text-muted-foreground">
            {company.phone} · {company.address}
          </div>
        </div>
        <div className="mr-auto text-left">
          <div className="text-xs text-muted-foreground">فاتورة شراء</div>
          <div className="font-bold font-mono" dir="ltr">
            {invoice.id}
          </div>
        </div>
      </div>

      <div className="grid sm:grid-cols-2 gap-3">
        <div className="rounded-xl border bg-muted/20 p-4 space-y-2" style={box}>
          <div className="text-xs font-semibold text-muted-foreground mb-1">بيانات الفاتورة</div>
          <Field label="المورد" value={invoice.supplier} />
          {allSuppliers.length > 1 ? (
            <Field label="موردو الأصناف" value={allSuppliers.join(" · ")} />
          ) : null}
          <Field label="رقم الفاتورة" value={invoice.id} bold />
          <Field label="التاريخ" value={invoice.date} />
          {moneyView.kind === "import" ? (
          <Field label="نوع الشحن" value={invoice.shippingType || "—"} />
          ) : null}
        </div>
        <div className="rounded-xl border bg-muted/20 p-4 space-y-2" style={box}>
          <div className="text-xs font-semibold text-muted-foreground mb-1">العملة والمبالغ</div>
          <Field label="العملة" value={currency === "EGP" ? "جنيه مصري" : currency} />
          {moneyView.showFx ? (
            <Field
              label="سعر الصرف"
              value={`${moneyDec(moneyView.exchangeRate, 4)} ج.م لكل 1 ${currency}`}
            />
          ) : null}
          <Field
            label="مبلغ الفاتورة"
            value={`${moneyDec(moneyView.invoiceAmount || items.reduce((s, it) => s + lineTotal(it), 0))} ${currencyTag}`}
            bold={!moneyView.showFx}
          />
          {moneyView.showFx ? (
          <Field label="الإجمالي بالجنيه" value={`${money(moneyView.egpAmount)} ج.م`} bold />
          ) : null}
        </div>
      </div>

      <div className="rounded-xl border overflow-hidden">
        <div className="px-4 py-2 border-b bg-muted/40 text-sm font-semibold">الأصناف</div>
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-muted/30">
              {["#", "المنتج", "الوحدة", "الكمية", "سعر الوحدة", "الإجمالي", "الموقع"].map((h) => (
                <th key={h} className="px-3 py-2.5 text-right font-bold">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {items.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-3 py-6 text-center text-muted-foreground">
                  لا توجد أصناف
                </td>
              </tr>
            ) : (
              items.map((item, i) => (
                <tr key={i} className="border-t">
                  <td className="px-3 py-2 text-muted-foreground">{i + 1}</td>
                  <td className="px-3 py-2 font-medium">{item.name}</td>
                  <td className="px-3 py-2">{item.unit || item.unitPiece || "—"}</td>
                  <td className="px-3 py-2">{item.qty}</td>
                  <td className="px-3 py-2" dir="ltr">
                    {moneyDec(item.unitPrice)} {currencyTag}
                  </td>
                  <td className="px-3 py-2 font-semibold" dir="ltr">
                    {moneyDec(lineTotal(item))} {currencyTag}
                  </td>
                  <td className="px-3 py-2 text-xs text-muted-foreground">
                    {itemLocation(item) || "—"}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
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
