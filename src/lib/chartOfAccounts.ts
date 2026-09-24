import type { Account } from "@/lib/accounts";

export type MainSection = "assets" | "equity" | "liabilities" | "revenue" | "expenses";

/** القائمة المالية: مركز مالي أو دخل */
export type FinancialStatement = "financial_position" | "income";

export const mainSectionLabels: Record<MainSection, string> = {
  assets: "الأصول",
  equity: "حقوق الملكية",
  liabilities: "الالتزامات",
  revenue: "الإيرادات",
  expenses: "المصروفات",
};

export const statementLabels: Record<FinancialStatement, string> = {
  financial_position: "قائمة المركز المالي",
  income: "قائمة الدخل",
};

/** ربط كل تبويب رئيسي بالقائمة المالية التي يصب فيها (حسب ملف الإكسيل) */
export const sectionStatement: Record<MainSection, FinancialStatement> = {
  assets: "financial_position",
  liabilities: "financial_position",
  equity: "financial_position",
  revenue: "income",
  expenses: "income",
};

type RawAccount = {
  code: string;
  name: string;
  nameEn?: string;
  mainSection: MainSection;
  /** حسابات مجمعة إهلاك/مردودات — طبيعة معكوسة */
  contra?: boolean;
  systemRole?: string;
  accountCategory?: Account["accountCategory"];
  costCenter?: string;
  balance?: number;
  /** رصيد أول المدة */
  openingBalance?: number;
  /** مخفي من العرض الافتراضي */
  hidden?: boolean;
};

/** الحسابات المخفية افتراضياً: الأصول غير الملموسة وأصول حق الانتفاع وما يتبعها */
const HIDDEN_CODES = new Set(["12", "121", "122", "123", "13", "133", "537", "538"]);

const CREDIT_CONTRA = new Set(["116", "123", "133", "42", "421", "422", "514"]);

function parentCodeOf(code: string): string | null {
  if (code.length <= 1) return null;
  return code.slice(0, -1);
}

function inferType(section: MainSection, code: string): Account["type"] {
  if (section === "assets") {
    if (code.startsWith("11")) return "fixed_asset";
    return "asset";
  }
  if (section === "equity") return "equity";
  if (section === "liabilities") {
    if (code.startsWith("31")) return "long_liability";
    return "liability";
  }
  if (section === "revenue") return "revenue";
  if (code.startsWith("51")) return "cogs";
  if (code.startsWith("52")) return "operating_expense";
  if (code.startsWith("53")) return "admin_expense";
  if (code.startsWith("54")) return "other";
  return "admin_expense";
}

function inferNature(section: MainSection, code: string, contra?: boolean): Account["nature"] {
  if (contra || CREDIT_CONTRA.has(code)) {
    if (section === "assets") return "credit";
    if (section === "revenue") return "debit";
    return "credit";
  }
  switch (section) {
    case "assets":
    case "expenses":
      return "debit";
    case "liabilities":
    case "equity":
    case "revenue":
      return "credit";
    default:
      return "debit";
  }
}

const RAW: RawAccount[] = [
  // ─── 1 الأصول ───
  { code: "1", name: "الأصول", nameEn: "Assets", mainSection: "assets" },
  { code: "11", name: "الأصول الثابتة", nameEn: "Fixed Assets", mainSection: "assets" },
  { code: "111", name: "أراضي وعقارات", mainSection: "assets" },
  { code: "112", name: "آلات ومعدات", mainSection: "assets" },
  { code: "113", name: "وسائل نقل وانتقال (سيارات)", mainSection: "assets", costCenter: "النقل والتوزيع" },
  { code: "114", name: "أثاث وتجهيزات مكتبية", mainSection: "assets" },
  { code: "115", name: "أجهزة حاسب آلي", mainSection: "assets" },
  { code: "116", name: "مجمع إهلاك أصول ثابتة (دائن)", mainSection: "assets", contra: true, systemRole: "depreciation" },
  { code: "12", name: "أصول غير ملموسة", mainSection: "assets" },
  { code: "121", name: "برامج حاسب آلي وأنظمة", mainSection: "assets" },
  { code: "122", name: "علامات تجارية", mainSection: "assets" },
  { code: "123", name: "مجمع استهلاك أصول غير ملموسة (دائن)", mainSection: "assets", contra: true },
  { code: "13", name: "أصول حق انتفاع", mainSection: "assets" },
  { code: "133", name: "مجمع استهلاك أصول حق انتفاع (دائن)", mainSection: "assets", contra: true },
  { code: "14", name: "الأصول المتداولة", mainSection: "assets" },
  { code: "141", name: "المخزون", mainSection: "assets", accountCategory: "inventory", costCenter: "المخازن" },
  { code: "1411", name: "مخزن قطع غيار رئيسي", mainSection: "assets", accountCategory: "inventory", systemRole: "inventory_main", costCenter: "المخازن" },
  { code: "1412", name: "مخزن قطع غيار فرعي", mainSection: "assets", accountCategory: "inventory", systemRole: "inventory_sub", costCenter: "المخازن" },
  { code: "1413", name: "بضاعة بالطريق", mainSection: "assets", accountCategory: "inventory", costCenter: "المشتريات" },
  { code: "142", name: "حسابات العملاء", mainSection: "assets", accountCategory: "customers", systemRole: "customers", costCenter: "المبيعات" },
  { code: "143", name: "الضرائب (أرصدة مدينة)", mainSection: "assets", accountCategory: "taxes" },
  { code: "1431", name: "ضريبة القيمة المضافة - مدين", mainSection: "assets", accountCategory: "taxes", systemRole: "tax_vat_debit" },
  { code: "1432", name: "خصم من المنبع", mainSection: "assets", accountCategory: "taxes" },
  { code: "144", name: "أرصدة مدينة أخرى وتسويات", mainSection: "assets" },
  { code: "1441", name: "مصروفات مقدمة", mainSection: "assets" },
  { code: "1442", name: "إيرادات مستحقة", mainSection: "assets" },
  { code: "1443", name: "موردون - دفعات مقدمة", mainSection: "assets" },
  { code: "1444", name: "شيكات تحت التحصيل", mainSection: "assets", accountCategory: "customers" },
  { code: "145", name: "اعتمادات مستندية (استيراد)", mainSection: "assets", costCenter: "المشتريات" },
  { code: "146", name: "النقدية وما في حكمها", mainSection: "assets", accountCategory: "banks" },
  { code: "1461", name: "الصندوق", mainSection: "assets", systemRole: "cash", costCenter: "الإدارة" },
  { code: "1462", name: "بنوك - عملة محلية", mainSection: "assets", accountCategory: "banks", systemRole: "bank" },
  { code: "1463", name: "بنوك - عملة أجنبية", mainSection: "assets", accountCategory: "banks" },

  // ─── 2 حقوق الملكية ───
  { code: "2", name: "حقوق الملكية", nameEn: "Equity", mainSection: "equity" },
  { code: "21", name: "رأس المال", mainSection: "equity", systemRole: "capital" },
  { code: "22", name: "احتياطيات", mainSection: "equity" },
  { code: "23", name: "أرباح مرحلة", mainSection: "equity", systemRole: "retained_earnings" },
  { code: "24", name: "صافي ربح أو خسارة العام", mainSection: "equity" },

  // ─── 3 الالتزامات ───
  { code: "3", name: "الالتزامات", nameEn: "Liabilities", mainSection: "liabilities" },
  { code: "31", name: "التزامات طويلة الأجل", mainSection: "liabilities" },
  { code: "311", name: "قروض طويلة الأجل", mainSection: "liabilities", accountCategory: "banks" },
  { code: "312", name: "التزامات عقود تأجير غير متداولة", mainSection: "liabilities" },
  { code: "32", name: "التزامات متداولة", mainSection: "liabilities" },
  { code: "321", name: "الموردون", mainSection: "liabilities", accountCategory: "suppliers", systemRole: "suppliers", costCenter: "المشتريات" },
  { code: "3211", name: "موردون خارجيون", mainSection: "liabilities", accountCategory: "suppliers" },
  { code: "3212", name: "موردون محليون", mainSection: "liabilities", accountCategory: "suppliers" },
  { code: "322", name: "الضرائب (أرصدة دائنة)", mainSection: "liabilities", accountCategory: "taxes" },
  { code: "3221", name: "مصلحة الضرائب - قيمة مضافة (دائنة)", mainSection: "liabilities", accountCategory: "taxes", systemRole: "tax_vat_credit" },
  { code: "3222", name: "مصلحة الضرائب - كسب عمل", mainSection: "liabilities", accountCategory: "taxes", systemRole: "payroll_income_tax" },
  { code: "3223", name: "مصلحة الضرائب - خصم وتحصيل (دائنة)", mainSection: "liabilities", accountCategory: "taxes" },
  { code: "3224", name: "مساهمة تكافلية", mainSection: "liabilities", systemRole: "payroll_martyrs" },
  { code: "323", name: "أرصدة دائنة أخرى", mainSection: "liabilities" },
  { code: "3231", name: "مصروفات مستحقة", mainSection: "liabilities", systemRole: "payroll_wages_payable" },
  { code: "3232", name: "عملاء - دفعات مقدمة", mainSection: "liabilities", costCenter: "المبيعات" },
  { code: "3233", name: "أوراق دفع (شيكات صادرة)", mainSection: "liabilities" },
  { code: "3234", name: "تسهيلات", mainSection: "liabilities", accountCategory: "banks" },
  { code: "3235", name: "قروض قصيرة الأجل", mainSection: "liabilities", accountCategory: "banks" },
  { code: "3236", name: "التزامات عقود تأجير متداولة", mainSection: "liabilities" },

  // ─── 4 الإيرادات ───
  { code: "4", name: "الإيرادات", nameEn: "Revenue", mainSection: "revenue" },
  { code: "41", name: "مبيعات قطع غيار", mainSection: "revenue", systemRole: "sales", costCenter: "المبيعات" },
  { code: "42", name: "مردودات وخصومات مبيعات (مدين)", mainSection: "revenue", contra: true, costCenter: "المبيعات" },
  { code: "421", name: "مردودات مبيعات", mainSection: "revenue", contra: true, systemRole: "salesReturns", costCenter: "المبيعات" },
  { code: "422", name: "خصم مسموح به", mainSection: "revenue", contra: true, systemRole: "salesDiscount", costCenter: "المبيعات" },
  { code: "43", name: "إيرادات متنوعة", mainSection: "revenue" },
  { code: "44", name: "أرباح فروق عملة", mainSection: "revenue", systemRole: "fx_gain" },

  // ─── 5 المصروفات ───
  { code: "5", name: "المصروفات", nameEn: "Expenses", mainSection: "expenses" },
  { code: "51", name: "تكلفة البضاعة المباعة", mainSection: "expenses", systemRole: "cogs" },
  { code: "511", name: "مشتريات بضاعة", mainSection: "expenses", systemRole: "purchases", costCenter: "المشتريات" },
  { code: "512", name: "رسوم جمركية ومصروفات تخليص", mainSection: "expenses", costCenter: "المشتريات" },
  { code: "513", name: "تأمين ونقل مشتريات", mainSection: "expenses", costCenter: "المشتريات" },
  { code: "514", name: "مردودات مشتريات", mainSection: "expenses", contra: true, systemRole: "purchaseReturns", costCenter: "المشتريات" },
  { code: "52", name: "مصروفات بيعية وتوزيع", mainSection: "expenses", costCenter: "المبيعات" },
  { code: "521", name: "أجور ورواتب بيعية", mainSection: "expenses", costCenter: "المبيعات" },
  { code: "522", name: "عمولات مبيعات", mainSection: "expenses", costCenter: "المبيعات" },
  { code: "523", name: "نقل مبيعات للعملاء", mainSection: "expenses", costCenter: "النقل والتوزيع" },
  { code: "524", name: "دعاية وإعلان", mainSection: "expenses", costCenter: "التسويق" },
  { code: "53", name: "مصروفات عمومية وإدارية", mainSection: "expenses", costCenter: "الإدارة" },
  { code: "531", name: "أجور ورواتب إدارية", mainSection: "expenses", systemRole: "salaries", costCenter: "الموارد البشرية" },
  { code: "532", name: "تأمينات اجتماعية", mainSection: "expenses", systemRole: "payroll_si_expense", costCenter: "الموارد البشرية" },
  { code: "533", name: "إيجارات ومرافق", mainSection: "expenses", costCenter: "الإدارة" },
  { code: "534", name: "صيانة", mainSection: "expenses", costCenter: "الصيانة" },
  { code: "535", name: "أدوات كتابية ومطبوعات", mainSection: "expenses" },
  { code: "536", name: "إهلاك أصول ثابتة", mainSection: "expenses" },
  { code: "537", name: "استهلاك أصول غير ملموسة", mainSection: "expenses" },
  { code: "538", name: "استهلاك أصول حق انتفاع", mainSection: "expenses" },
  { code: "539", name: "مصروفات متنوعة وإكراميات", mainSection: "expenses" },
  { code: "54", name: "مصروفات تمويلية", mainSection: "expenses" },
  { code: "541", name: "مصروفات وعمولات بنكية", mainSection: "expenses", accountCategory: "banks" },
  { code: "542", name: "خسائر فروق عملة", mainSection: "expenses", systemRole: "fx_loss" },
  { code: "543", name: "فوائد تمويلية - حق انتفاع", mainSection: "expenses" },
];

export function buildChartOfAccounts(): Account[] {
  const createdAt = "2026-01-01";
  return RAW.map((r) => {
    const type = inferType(r.mainSection, r.code);
    const nature = inferNature(r.mainSection, r.code, r.contra);
    return {
      code: r.code,
      name: r.name,
      nameEn: r.nameEn ?? r.name,
      type,
      nature,
      parentCode: parentCodeOf(r.code),
      balance: r.balance ?? 0,
      isSystemAccount: !!r.systemRole,
      systemRole: r.systemRole,
      isActive: true,
      notes: "",
      createdAt,
      accountCategory: r.accountCategory ?? "general",
      costCenter: r.costCenter ?? "عام",
      mainSection: r.mainSection,
      statement: sectionStatement[r.mainSection],
      // كل حسابات الشجرة الأساسية مقفولة (ثوابت) — يُسمح فقط بإضافة فروع داخلها وإدخال رصيد افتتاحي
      isLocked: true,
      isHidden: r.hidden ?? HIDDEN_CODES.has(r.code),
      openingBalance: r.openingBalance ?? 0,
    };
  });
}

export const chartOfAccountsSeed = buildChartOfAccounts();

export function getAccountByRole(accounts: Account[], role: string): Account | undefined {
  return accounts.find((a) => a.systemRole === role && a.isActive);
}

export function getAccountByCode(accounts: Account[], code: string): Account | undefined {
  return accounts.find((a) => a.code === code);
}
