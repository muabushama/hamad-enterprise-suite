export type VoiceNavTarget = {
  title: string;
  path: string;
  keywords: string[];
};

/** أوامر صوتية → مسارات النظام */
export const VOICE_NAV_TARGETS: VoiceNavTarget[] = [
  { title: "الشاشة الرئيسية", path: "/home", keywords: ["الشاشة الرئيسية", "الشاشه الرئيسيه", "الرئيسية", "الرئيسيه", "home"] },
  { title: "لوحة التحكم", path: "/", keywords: ["لوحة التحكم", "dashboard"] },
  { title: "شجرة الحسابات", path: "/finance/accounts", keywords: ["شجرة الحسابات", "شجره الحسابات", "الحسابات", "شجرة حسابات", "accounts tree", "accounts"] },
  { title: "خريطة الحسابات", path: "/finance/treemap", keywords: ["خريطة الحسابات", "treemap", "خريطة"] },
  { title: "الخزينة", path: "/finance/treasury", keywords: ["الخزينة", "الخزينه", "treasury", "خزينة"] },
  { title: "المصروفات", path: "/finance/expenses", keywords: ["المصروفات", "مصروفات", "expenses"] },
  { title: "القيود المحاسبية", path: "/finance/journal", keywords: ["القيود", "قيود محاسبية", "journal", "دفتر اليومية"] },
  { title: "التقارير المالية", path: "/finance/reports", keywords: ["التقارير المالية", "تقارير مالية", "financial reports"] },
  { title: "تقارير المشتريات والمبيعات", path: "/finance/commercial-reports", keywords: ["تقارير المشتريات", "تقارير المبيعات", "مشتريات ومبيعات"] },
  { title: "فواتير البيع", path: "/sales/invoices", keywords: ["فواتير البيع", "فاتورة بيع", "مبيعات", "sales"] },
  { title: "العملاء", path: "/parties/customers", keywords: ["العملاء", "عملاء", "customers"] },
  { title: "الموردين", path: "/parties/suppliers", keywords: ["الموردين", "موردين", "suppliers"] },
  { title: "عميل مورد", path: "/parties/customer-suppliers", keywords: ["عميل مورد", "عميل ومورد"] },
  { title: "نقطة البيع", path: "/sales/pos", keywords: ["نقطة البيع", "نقطه البيع", "كاشير", "pos"] },
  { title: "فواتير نقطة البيع", path: "/sales/pos/invoices", keywords: ["فواتير نقطة البيع", "فواتير pos"] },
  { title: "خصم طلبات نقطة بيع POS", path: "/sales/pos/discounts", keywords: ["خصم طلبات", "خصم نقطة البيع", "خصم pos"] },
  { title: "عملاء نقاط البيع", path: "/sales/pos/customers", keywords: ["عملاء نقاط البيع", "عملاء pos"] },
  { title: "الكمبيالات", path: "/sales/promissory-notes", keywords: ["الكمبيالات", "كمبيالة", "كمبياله"] },
  { title: "دفعات مالية", path: "/finance/payment-plans", keywords: ["دفعات مالية", "دفعات", "أقساط مالية"] },
  { title: "بضاعة أول المدة", path: "/parties/opening-stock", keywords: ["بضاعة أول المدة", "بضاعه اول المده", "مخزون أول المدة"] },
  { title: "فروع النشاط", path: "/warehouse/branches", keywords: ["فروع النشاط", "فرع نشاط", "فروع المخزن", "فرع مخزن"] },
  { title: "الوحدات", path: "/products/units", keywords: ["الوحدات", "وحدات", "units"] },
  { title: "تسكين المنتجات", path: "/warehouse/placement", keywords: ["تسكين", "تسكين المنتجات"] },
  { title: "فاتورة شراء مصرية", path: "/purchases/invoices/local", keywords: ["فواتير الشراء", "فاتورة شراء مصرية", "مشتريات", "purchases"] },
  { title: "فاتورة شراء استيرادية", path: "/purchases/invoices/import", keywords: ["فاتورة شراء استيرادية", "استيراد", "فاتورة استيراد"] },
  { title: "التكلفة الاستيرادية", path: "/purchases/landed-cost", keywords: ["التكلفة الاستيرادية", "landed cost", "تكلفة استيراد"] },
  { title: "المخزون", path: "/warehouse/inventory", keywords: ["المخزون", "مخزون", "inventory", "stock"] },
  { title: "جميع المنتجات", path: "/products/all", keywords: ["جميع المنتجات", "المنتجات", "كتالوج", "catalog", "products"] },
  { title: "إضافة منتج", path: "/products/new", keywords: ["إضافة منتج", "منتج جديد", "add product"] },
  { title: "بلد المنشأ", path: "/products/origins", keywords: ["بلد المنشأ", "بلد المنشا", "origins", "country"] },
  { title: "أصناف المنتجات", path: "/products/categories", keywords: ["الأصناف", "اصناف", "تصنيفات", "categories"] },
  { title: "كارت المنتج", path: "/products/card", keywords: ["كارت المنتج", "كارت الصنف", "تفاصيل المنتج", "product card"] },
  { title: "الموظفين", path: "/hr/employees", keywords: ["الموظفين", "موظفين", "employees", "hr employees"] },
  { title: "هيكل الأقسام", path: "/hr/employees/departments", keywords: ["هيكل الأقسام", "الأقسام والهياكل", "الاقسام والهياكل", "الأقسام", "اقسام"] },
  { title: "أماكن العمل", path: "/hr/locations", keywords: ["أماكن العمل", "اماكن العمل", "أماكن الحضور"] },
  { title: "الحضور والانصراف", path: "/hr/attendance", keywords: ["الحضور", "الانصراف", "attendance"] },
  { title: "الرواتب", path: "/hr/payroll-2", keywords: ["الرواتب", "رواتب", "راتب", "مرتبات", "كشف مرتبات", "payroll"] },
  { title: "رفع شيت Excel", path: "/hr/payroll-2", keywords: ["رفع شيت المرتبات", "رفع شيت", "رفع اكسل", "مرتبات 2", "المرتبات والموظفين"] },
  { title: "ربط Google Sheet", path: "/hr/google-sheets", keywords: ["ربط جوجل شيت", "جوجل شيت", "google sheets", "google sheet"] },
  { title: "المديونيات والسلف", path: "/hr/debts", keywords: ["المديونيات والسلف", "المديونيات", "مديونيات", "المديونية", "مديونية", "السلف", "سلف", "سلفة"] },
  { title: "الإجازات", path: "/hr/leaves", keywords: ["الإجازات", "اجازات", "leaves"] },
  { title: "المهام", path: "/hr/tasks", keywords: ["المهام", "مهام", "tasks"] },
  { title: "الرسائل", path: "/messages", keywords: ["الرسائل", "رسائل", "محادثات", "شات", "chat", "messages"] },
  { title: "الشكاوى", path: "/support/tickets", keywords: ["الشكاوى", "شكاوى", "complaints", "tickets"] },
  { title: "المقترحات", path: "/support/suggestions", keywords: ["المقترحات", "مقترحات", "suggestions"] },
  { title: "تذاكر الصيانة", path: "/maintenance/jobcards", keywords: ["صيانة", "تذاكر الصيانة", "job cards", "maintenance"] },
  { title: "الشؤون القانونية", path: "/legal/cases", keywords: ["قضايا", "قانونية", "legal", "cases"] },
  { title: "العقود", path: "/legal/contracts", keywords: ["العقود", "عقود", "contracts"] },
  { title: "البحث الصوتي", path: "/tools/voice-search", keywords: ["البحث الصوتي", "بحث صوتي", "voice search"] },
  { title: "الإعدادات", path: "/admin/settings", keywords: ["الإعدادات", "اعدادات", "settings"] },
  { title: "سجل التدقيق", path: "/admin/audit", keywords: ["سجل التدقيق", "تدقيق", "audit"] },
  { title: "عمليات الجرد", path: "/stocktake", keywords: ["الجرد", "جرد", "stocktake"] },
];

export function normalizeArabicVoiceInput(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/\s+/g, " ");
}

export function matchVoiceNavigation(transcript: string): VoiceNavTarget | null {
  const normalized = normalizeArabicVoiceInput(transcript);
  if (!normalized) return null;

  let best: { target: VoiceNavTarget; score: number } | null = null;

  for (const target of VOICE_NAV_TARGETS) {
    for (const kw of target.keywords) {
      const nk = normalizeArabicVoiceInput(kw);
      if (!nk) continue;
      if (normalized.includes(nk) || nk.includes(normalized)) {
        const score = nk.length;
        if (!best || score > best.score) best = { target, score };
      }
    }
  }

  return best?.target ?? null;
}

export function isSpeechRecognitionSupported(): boolean {
  if (typeof window === "undefined") return false;
  return Boolean(
    (window as Window & { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown })
      .SpeechRecognition ||
      (window as Window & { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition
  );
}
