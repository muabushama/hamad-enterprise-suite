/**
 * توليد رد من بيانات السيستم الحالية — مش بنك أسئلة جاهزة.
 * يجمع الحقائق المطابقة للسؤال ويصيغ فقرات حسب الأرقام الموجودة الآن.
 */
import { normalizeAr } from "@/lib/ai/arabic";
import { forecastSeries, monthLabelAr } from "@/lib/ai/forecast";
import { retrieveCompanyDocs, trainCompanyModel } from "@/lib/ai/companyModel";
import type { Answer, ChartSpec, TableSpec } from "@/lib/ai/questionEngine";
import type { SystemSnapshot } from "@/lib/ai/systemIndex";

const EGP = (v: number) => `${Math.round(v).toLocaleString("ar-EG")} ج.م`;
const NUM = (v: number) => Math.round(v).toLocaleString("ar-EG");
const PCT = (v: number) => `${v.toFixed(1)}%`;

function includesAny(q: string, words: string[]) {
  return words.some((w) => q.includes(w));
}

function scoreName(q: string, name: string) {
  const n = normalizeAr(name);
  if (!n || n.length < 2) return 0;
  if (q.includes(n)) return n.length + 6;
  return n.split(/\s+/).filter((w) => w.length > 2 && q.includes(w)).length * 4;
}

export function generateAnswer(question: string, snap: SystemSnapshot): Answer {
  try {
    trainCompanyModel();
  } catch {
    /* التدريب اختياري أثناء التوليد */
  }

  const q = normalizeAr(question);
  const t = snap.totals;
  const sources = new Set<string>();
  const paragraphs: string[] = [];
  const bullets: string[] = [];
  let table: TableSpec | undefined;
  let chart: ChartSpec | undefined;

  const product = [...snap.products].sort((a, b) => scoreName(q, a.name) - scoreName(q, b.name)).pop();
  const productScore = product ? scoreName(q, product.name) || (product.sku && q.includes(normalizeAr(product.sku)) ? 8 : 0) : 0;
  const customer = [...snap.customers].sort((a, b) => scoreName(q, a.name) - scoreName(q, b.name)).pop();
  const customerScore = customer ? scoreName(q, customer.name) : 0;
  const supplier = [...snap.suppliers].sort((a, b) => scoreName(q, a.name) - scoreName(q, b.name)).pop();
  const supplierScore = supplier ? scoreName(q, supplier.name) : 0;
  const employee = [...(snap.employees ?? [])].sort((a, b) => scoreName(q, a.name) - scoreName(q, b.name)).pop();
  const employeeScore = employee ? scoreName(q, employee.name) || (employee.id && q.includes(normalizeAr(employee.id)) ? 8 : 0) : 0;
  const invoice = snap.sales.find((s) => q.includes(normalizeAr(s.id)));

  const wantSales = includesAny(q, ["بيع", "مبيعات", "ايراد", "فاتوره"]);
  const wantProfit = includesAny(q, ["ربح", "خساره", "هامش", "مكسب"]);
  const wantStock = includesAny(q, ["مخزون", "رصيد", "صنف", "راكد", "ناقص", "جرد"]);
  const wantHr = includesAny(q, ["موظف", "حضور", "بصمه", "اجازه", "مهام", "اذن"]);
  const wantMoney = includesAny(q, ["مديون", "ذمم", "تحصيل", "خزينه", "كاش", "مستحق"]);
  const wantBuy = includesAny(q, ["شراء", "مشتريات", "مورد"]);
  const wantForecast = includesAny(q, ["توقع", "هيبقي", "هبيع", "هكسب", "المستقبل", "جاي"]);
  const named =
    productScore >= 4 || customerScore >= 4 || supplierScore >= 4 || employeeScore >= 4 || Boolean(invoice);

  if (invoice) {
    sources.add("فواتير البيع");
    paragraphs.push(
      `حسب فاتورة ${invoice.id} بتاريخ ${invoice.date}، العميل «${invoice.customer}» مطالب بـ ${EGP(invoice.total)}، اتسدد منها ${EGP(invoice.paid)} والمتبقي ${EGP(invoice.due)}.`,
    );
    if (invoice.lines.length) {
      const top = [...invoice.lines].sort((a, b) => b.total - a.total)[0];
      paragraphs.push(
        `فيها ${NUM(invoice.itemCount)} صنف، وأكبر بند «${top.name}» بقيمة ${EGP(top.total)}. الربح المحسوب على الفاتورة ${EGP(invoice.profit)}.`,
      );
      table = {
        title: `بنود ${invoice.id}`,
        columns: ["الصنف", "الكمية", "الإجمالي"],
        rows: invoice.lines.slice(0, 12).map((l) => [l.name, NUM(l.qty), EGP(l.total)]),
      };
    }
  }

  if (employeeScore >= 4 && employee) {
    sources.add("الموظفين");
    const att = (snap.attendanceToday ?? []).find((a) => a.employeeId === employee.id || a.name === employee.name);
    paragraphs.push(
      `الموظف «${employee.name}» (${employee.id}) شغّال ${employee.position || "بدون مسمى"} في ${employee.department || "بدون قسم"}، وحالته الحالية ${employee.status || "غير محددة"}.`,
    );
    if (att) {
      sources.add("الحضور");
      paragraphs.push(
        att.checkOut && att.checkOut !== "-"
          ? `نهاردة سجل حضور الساعة ${att.checkIn} وانصرف ${att.checkOut}${att.location ? ` من ${att.location}` : ""}.`
          : `نهاردة له بصمة دخول ${att.checkIn || "غير مسجّلة"} ولسه مفيش انصراف.`,
      );
    } else {
      paragraphs.push("مفيش بصمة لليوم ده على اسمه في سجلات الحضور.");
    }
    if (employee.salary) bullets.push(`الراتب المسجّل: ${employee.salary}`);
  }

  if (productScore >= 4 && product) {
    sources.add("المنتجات");
    sources.add("المخزون");
    const margin = product.revenue > 0 ? (product.profit / product.revenue) * 100 : 0;
    paragraphs.push(
      `الصنف «${product.name}» (${product.sku}) الرصيد الحالي ${NUM(product.stockQty)} وحدة بقيمة ${EGP(product.stockValue)}. حركة البيع المسجّلة ${NUM(product.qtySold)} وحدة بإيراد ${EGP(product.revenue)} وربح ${EGP(product.profit)}${product.revenue ? ` (هامش ${PCT(margin)})` : ""}.`,
    );
    if (product.salePrice || product.purchasePrice) {
      bullets.push(`سعر البيع ${EGP(product.salePrice)} · آخر تكلفة ${EGP(product.purchasePrice)}`);
    }
  }

  if (customerScore >= 4 && customer) {
    sources.add("العملاء");
    paragraphs.push(
      `العميل «${customer.name}» عليه ${NUM(customer.invoices)} فاتورة بإجمالي ${EGP(customer.total)}. سدّد ${EGP(customer.paid)} والمتبقي ${EGP(customer.due)}.`,
    );
    if (customer.lastDate) bullets.push(`آخر تعامل: ${customer.lastDate}`);
  }

  if (supplierScore >= 4 && supplier) {
    sources.add("الموردين");
    paragraphs.push(
      `المورد «${supplier.name}»: ${NUM(supplier.invoices)} فاتورة شراء بـ ${EGP(supplier.total)}، المدفوع ${EGP(supplier.paid)} والمستحق له ${EGP(supplier.due)}.`,
    );
  }

  const coverGeneral = !named || paragraphs.length === 0 || wantSales || wantProfit || wantStock || wantHr || wantMoney || wantBuy || wantForecast;

  if (coverGeneral && (wantSales || wantForecast || (!named && !wantHr && !wantStock && !wantBuy && !wantMoney))) {
    sources.add("فواتير البيع");
    const last = snap.monthly.sales[snap.monthly.sales.length - 1];
    paragraphs.push(
      `من دفاتر «${snap.companyName}» المبيعات الحالية ${EGP(t.salesTotal)} عبر ${NUM(t.salesCount)} فاتورة، والمحصّل منها ${EGP(t.salesPaid)} بينما المتبقي على العملاء ${EGP(t.receivable)}.`,
    );
    if (last) bullets.push(`آخر شهر مسجّل (${monthLabelAr(last.month)}): ${EGP(last.value)}`);
    if (snap.monthly.sales.length) {
      chart = {
        kind: "line",
        title: "المبيعات الشهرية",
        series: [{ name: "فعلي", key: "فعلي" }],
        data: snap.monthly.sales.map((p) => ({ month: monthLabelAr(p.month), فعلي: Math.round(p.value) })),
      };
    }
  }

  if (coverGeneral && (wantProfit || (!named && wantForecast))) {
    sources.add("الربح المحسوب");
    paragraphs.push(
      `الربح الإجمالي المحسوب ${EGP(t.grossProfit)} من نفس المبيعات، بهامش ${PCT(t.grossMarginPct)}.`,
    );
  }

  if (wantForecast && snap.monthly.sales.length) {
    const f = forecastSeries(snap.monthly.sales, q.match(/([0-9٠-٩]+)\s*شهر/) ? 3 : 3);
    if (f.points[0]) {
      sources.add("توقع من السلاسل");
      paragraphs.push(
        `لو الاتجاه فضِل زي ما هو، الشهر الجاي حوالي ${EGP(f.points[0].value)} (من ${EGP(f.points[0].low)} لـ ${EGP(f.points[0].high)}) بطريقة ${f.methodLabel} وبثقة ${f.confidence}%.`,
      );
    }
  }

  if (coverGeneral && (wantStock || includesAny(q, ["منتج", "اصناف"]))) {
    sources.add("المخزون");
    paragraphs.push(
      `المخزون واقف على ${NUM(t.stockQty)} وحدة قيمتها ${EGP(t.stockValue)} عبر ${NUM(t.productCount)} صنف.`,
    );
    if (snap.lowStock.length) {
      bullets.push(`${NUM(snap.lowStock.length)} صنف تحت حد الطلب — أضعفها «${snap.lowStock[0].name}» رصيد ${NUM(snap.lowStock[0].qty)}`);
      table =
        table ??
        {
          title: "أصناف ناقصة",
          columns: ["الصنف", "الرصيد", "الحد"],
          rows: snap.lowStock.slice(0, 8).map((r) => [r.name, NUM(r.qty), NUM(r.minQty)]),
        };
    }
    if (snap.deadStock.length) {
      bullets.push(`${NUM(snap.deadStock.length)} صنف راكد من غير بيع، أكبرهم قيمة «${snap.deadStock[0].name}»`);
    }
  }

  if (coverGeneral && wantBuy) {
    sources.add("فواتير الشراء");
    paragraphs.push(
      `المشتريات ${EGP(t.purchasesTotal)} من ${NUM(t.purchasesCount)} فاتورة، والمطلوب للموردين ${EGP(t.payable)}.`,
    );
  }

  if (coverGeneral && wantMoney) {
    sources.add("التحصيل");
    sources.add("الخزينة");
    paragraphs.push(
      `تحصيل الفواتير ${EGP(t.collections)}، ووارد الخزينة ${EGP(snap.treasury?.total ?? 0)} من ${NUM(snap.treasury?.count ?? 0)} حركة. نقاط البيع فيها ${NUM(snap.posCount)} فاتورة.`,
    );
    const dueCust = snap.customers.filter((c) => c.due > 0).slice(0, 5);
    if (dueCust.length) {
      table =
        table ??
        {
          title: "مديونيات العملاء",
          columns: ["العميل", "المتبقي"],
          rows: dueCust.map((c) => [c.name, EGP(c.due)]),
        };
    }
  }

  if (coverGeneral && wantHr) {
    sources.add("الموظفين");
    const present = (snap.attendanceToday ?? []).filter((a) => a.checkIn && a.checkIn !== "-");
    paragraphs.push(
      `الموظفين المسجّلين ${NUM(snap.employees?.length ?? 0)}. حضور اليوم ${NUM(present.length)}، الإجازات ${NUM(snap.leaves?.length ?? 0)}، والمهام ${NUM(snap.tasks?.length ?? 0)}.`,
    );
    if (present.length) {
      table =
        table ??
        {
          title: "حضور اليوم",
          columns: ["الموظف", "دخول", "خروج"],
          rows: present.slice(0, 12).map((a) => [a.name, a.checkIn || "—", a.checkOut || "—"]),
        };
    }
  }

  if (!paragraphs.length) {
    const retrieved = retrieveCompanyDocs(question, 6);
    if (retrieved.length) {
      retrieved.forEach((h) => sources.add(h.source));
      paragraphs.push(`من بيانات «${snap.companyName}» دلوقتي، أقرب حاجة لسؤالك:`);
      retrieved.forEach((h) => bullets.push(h.text));
    } else {
      paragraphs.push(
        t.salesCount || t.productCount || (snap.employees?.length ?? 0)
          ? `سألتك عن حاجة مش متحددة في السؤال. الوضع الحالي لـ«${snap.companyName}»: مبيعات ${EGP(t.salesTotal)}، ربح ${EGP(t.grossProfit)}، مخزون ${EGP(t.stockValue)}، موظفين ${NUM(snap.employees?.length ?? 0)}. حدّد اسم صنف أو عميل أو موظف وأولّد الرد من بياناته.`
          : "مفيش بيانات كافية في السيستم أقدر أولّد منها رد — بعد ما تدخل فواتير أو أصناف أو موظفين هرد من الأرقام الفعلية.",
      );
      sources.add("ملخص الشركة");
    }
  }

  const topProducts = [...snap.products].sort((a, b) => b.revenue - a.revenue).slice(0, 5);
  if (!table && topProducts.length && (wantSales || includesAny(q, ["افضل", "توب", "اكتر مبيع"]))) {
    table = {
      title: "أعلى الأصناف إيراداً",
      columns: ["الصنف", "الإيراد", "الربح", "الرصيد"],
      rows: topProducts.map((p) => [p.name, EGP(p.revenue), EGP(p.profit), NUM(p.stockQty)]),
    };
  }

  return {
    intent: named ? "overview" : wantForecast ? "forecast_sales" : "overview",
    text: paragraphs.join(" "),
    bullets: bullets.filter(Boolean).slice(0, 8),
    chart,
    table,
    confidence: named ? 88 : paragraphs.length ? 76 : 50,
    sources: [...sources],
  };
}
