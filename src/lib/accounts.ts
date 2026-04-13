export interface Account {
  code: string;
  name: string;
  nameEn: string;
  type: "asset" | "fixed_asset" | "liability" | "long_liability" | "equity" | "revenue" | "cogs" | "operating_expense" | "admin_expense" | "other";
  nature: "debit" | "credit";
  parentCode: string | null;
  balance: number;
  isSystemAccount: boolean;
  systemRole?: string;
  isActive: boolean;
  notes: string;
  createdAt: string;
  accountCategory: "customers" | "suppliers" | "inventory" | "taxes" | "banks" | "general";
  costCenter: string;
}

export const typeLabels: Record<string, string> = {
  asset: "أصول متداولة",
  fixed_asset: "أصول ثابتة",
  liability: "خصوم متداولة",
  long_liability: "خصوم طويلة الأجل",
  equity: "حقوق ملكية",
  revenue: "إيرادات",
  cogs: "تكلفة المبيعات",
  operating_expense: "مصروفات تشغيلية",
  admin_expense: "مصروفات إدارية",
  other: "حسابات أخرى",
};

export const typeColors: Record<string, string> = {
  asset: "bg-blue-500/10 text-blue-600 dark:text-blue-400",
  fixed_asset: "bg-cyan-500/10 text-cyan-600 dark:text-cyan-400",
  liability: "bg-red-500/10 text-red-600 dark:text-red-400",
  long_liability: "bg-rose-500/10 text-rose-600 dark:text-rose-400",
  equity: "bg-purple-500/10 text-purple-600 dark:text-purple-400",
  revenue: "bg-green-500/10 text-green-600 dark:text-green-400",
  cogs: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
  operating_expense: "bg-orange-500/10 text-orange-600 dark:text-orange-400",
  admin_expense: "bg-yellow-500/10 text-yellow-600 dark:text-yellow-400",
  other: "bg-gray-500/10 text-gray-600 dark:text-gray-400",
};

export const natureLabels: Record<string, string> = { debit: "مدين", credit: "دائن" };

export const accountCategoryLabels: Record<string, string> = {
  customers: "عملاء",
  suppliers: "موردين",
  inventory: "مخزون",
  taxes: "ضرائب",
  banks: "بنوك",
  general: "عام",
};

export const costCenterOptions = [
  "عام", "المبيعات", "المشتريات", "الإدارة", "المخازن",
  "التسويق", "الإنتاج", "الموارد البشرية", "تكنولوجيا المعلومات",
  "الصيانة", "النقل والتوزيع", "الشؤون القانونية",
];

export const systemRoleLabels: Record<string, string> = {
  cash: "الخزنة الرئيسية",
  bank: "البنك الرئيسي",
  customers: "حساب العملاء",
  suppliers: "حساب الموردين",
  sales: "حساب المبيعات",
  purchases: "حساب المشتريات",
  tax_vat: "ضريبة القيمة المضافة",
  tax_income: "ضريبة الدخل",
  discount: "حساب الخصومات",
  inventory: "حساب المخزون",
  salaries: "حساب المرتبات",
  cogs: "تكلفة البضاعة المباعة",
  retained_earnings: "الأرباح المحتجزة",
  capital: "رأس المال",
  depreciation: "مجمع الإهلاك",
  currency_diff: "فروق العملة",
};

export const initialAccounts: Account[] = [
  // 1 - الأصول المتداولة
  { code: "1", name: "الأصول المتداولة", nameEn: "Current Assets", type: "asset", nature: "debit", parentCode: null, balance: 0, isSystemAccount: false, isActive: true, notes: "", createdAt: "2026-01-01", accountCategory: "general", costCenter: "عام" },
  { code: "1.1", name: "النقدية والبنوك", nameEn: "Cash & Banks", type: "asset", nature: "debit", parentCode: "1", balance: 0, isSystemAccount: false, isActive: true, notes: "", createdAt: "2026-01-01", accountCategory: "banks", costCenter: "عام" },
  { code: "1.1.1", name: "الخزنة الرئيسية", nameEn: "Main Cash", type: "asset", nature: "debit", parentCode: "1.1", balance: 2340000, isSystemAccount: true, systemRole: "cash", isActive: true, notes: "الخزنة الرئيسية للشركة", createdAt: "2026-01-01", accountCategory: "general", costCenter: "الإدارة" },
  { code: "1.1.2", name: "البنك الأهلي المصري", nameEn: "NBE Bank", type: "asset", nature: "debit", parentCode: "1.1", balance: 3200000, isSystemAccount: true, systemRole: "bank", isActive: true, notes: "", createdAt: "2026-01-01", accountCategory: "banks", costCenter: "الإدارة" },
  { code: "1.1.3", name: "بنك مصر", nameEn: "Banque Misr", type: "asset", nature: "debit", parentCode: "1.1", balance: 2000000, isSystemAccount: false, isActive: true, notes: "", createdAt: "2026-01-01", accountCategory: "banks", costCenter: "الإدارة" },
  { code: "1.1.4", name: "خزنة الفرع", nameEn: "Branch Cash", type: "asset", nature: "debit", parentCode: "1.1", balance: 450000, isSystemAccount: false, isActive: true, notes: "", createdAt: "2026-01-01", accountCategory: "general", costCenter: "المبيعات" },
  { code: "1.2", name: "العملاء وأوراق القبض", nameEn: "Receivables", type: "asset", nature: "debit", parentCode: "1", balance: 0, isSystemAccount: false, isActive: true, notes: "", createdAt: "2026-01-01", accountCategory: "customers", costCenter: "المبيعات" },
  { code: "1.2.1", name: "العملاء", nameEn: "Accounts Receivable", type: "asset", nature: "debit", parentCode: "1.2", balance: 1850000, isSystemAccount: true, systemRole: "customers", isActive: true, notes: "إجمالي أرصدة العملاء", createdAt: "2026-01-01", accountCategory: "customers", costCenter: "المبيعات" },
  { code: "1.2.2", name: "شيكات تحت التحصيل", nameEn: "Checks Receivable", type: "asset", nature: "debit", parentCode: "1.2", balance: 680000, isSystemAccount: false, isActive: true, notes: "", createdAt: "2026-01-01", accountCategory: "customers", costCenter: "المبيعات" },
  { code: "1.2.3", name: "أقساط مستحقة", nameEn: "Installments Receivable", type: "asset", nature: "debit", parentCode: "1.2", balance: 1200000, isSystemAccount: false, isActive: true, notes: "", createdAt: "2026-01-01", accountCategory: "customers", costCenter: "المبيعات" },
  { code: "1.3", name: "المخزون", nameEn: "Inventory", type: "asset", nature: "debit", parentCode: "1", balance: 0, isSystemAccount: false, isActive: true, notes: "", createdAt: "2026-01-01", accountCategory: "inventory", costCenter: "المخازن" },
  { code: "1.3.1", name: "مخزون بضاعة تامة", nameEn: "Finished Goods", type: "asset", nature: "debit", parentCode: "1.3", balance: 2800000, isSystemAccount: true, systemRole: "inventory", isActive: true, notes: "اسكوترات/دراجات/تروسيكلات جاهزة", createdAt: "2026-01-01", accountCategory: "inventory", costCenter: "المخازن" },
  { code: "1.3.2", name: "مخزون قطع غيار", nameEn: "Spare Parts", type: "asset", nature: "debit", parentCode: "1.3", balance: 950000, isSystemAccount: false, isActive: true, notes: "", createdAt: "2026-01-01", accountCategory: "inventory", costCenter: "المخازن" },
  { code: "1.3.3", name: "بضاعة بالطريق", nameEn: "Goods in Transit", type: "asset", nature: "debit", parentCode: "1.3", balance: 1500000, isSystemAccount: false, isActive: true, notes: "شحنات لم تصل بعد", createdAt: "2026-01-01", accountCategory: "inventory", costCenter: "المشتريات" },
  { code: "1.3.4", name: "مخزون تحت التجميع", nameEn: "WIP Inventory", type: "asset", nature: "debit", parentCode: "1.3", balance: 320000, isSystemAccount: false, isActive: true, notes: "", createdAt: "2026-01-01", accountCategory: "inventory", costCenter: "الإنتاج" },
  { code: "1.4", name: "مصروفات مدفوعة مقدماً", nameEn: "Prepaid Expenses", type: "asset", nature: "debit", parentCode: "1", balance: 120000, isSystemAccount: false, isActive: true, notes: "", createdAt: "2026-01-01", accountCategory: "general", costCenter: "الإدارة" },
  { code: "1.5", name: "حساب اعتمادات مستندية", nameEn: "Letters of Credit", type: "asset", nature: "debit", parentCode: "1", balance: 2100000, isSystemAccount: false, isActive: true, notes: "اعتمادات مفتوحة للاستيراد", createdAt: "2026-01-01", accountCategory: "general", costCenter: "المشتريات" },

  // 2 - الأصول الثابتة
  { code: "2", name: "الأصول الثابتة", nameEn: "Fixed Assets", type: "fixed_asset", nature: "debit", parentCode: null, balance: 0, isSystemAccount: false, isActive: true, notes: "", createdAt: "2026-01-01", accountCategory: "general", costCenter: "عام" },
  { code: "2.1", name: "أراضي ومباني", nameEn: "Land & Buildings", type: "fixed_asset", nature: "debit", parentCode: "2", balance: 4500000, isSystemAccount: false, isActive: true, notes: "", createdAt: "2026-01-01", accountCategory: "general", costCenter: "عام" },
  { code: "2.2", name: "سيارات ووسائل نقل", nameEn: "Vehicles", type: "fixed_asset", nature: "debit", parentCode: "2", balance: 1200000, isSystemAccount: false, isActive: true, notes: "", createdAt: "2026-01-01", accountCategory: "general", costCenter: "النقل والتوزيع" },
  { code: "2.3", name: "أجهزة ومعدات", nameEn: "Equipment", type: "fixed_asset", nature: "debit", parentCode: "2", balance: 850000, isSystemAccount: false, isActive: true, notes: "", createdAt: "2026-01-01", accountCategory: "general", costCenter: "عام" },
  { code: "2.4", name: "أثاث وتجهيزات", nameEn: "Furniture", type: "fixed_asset", nature: "debit", parentCode: "2", balance: 320000, isSystemAccount: false, isActive: true, notes: "", createdAt: "2026-01-01", accountCategory: "general", costCenter: "عام" },
  { code: "2.5", name: "مجمع الإهلاك", nameEn: "Accumulated Depreciation", type: "fixed_asset", nature: "credit", parentCode: "2", balance: -580000, isSystemAccount: true, systemRole: "depreciation", isActive: true, notes: "", createdAt: "2026-01-01", accountCategory: "general", costCenter: "عام" },

  // 3 - الخصوم المتداولة
  { code: "3", name: "الخصوم المتداولة", nameEn: "Current Liabilities", type: "liability", nature: "credit", parentCode: null, balance: 0, isSystemAccount: false, isActive: true, notes: "", createdAt: "2026-01-01", accountCategory: "general", costCenter: "عام" },
  { code: "3.1", name: "الموردين", nameEn: "Accounts Payable", type: "liability", nature: "credit", parentCode: "3", balance: 980000, isSystemAccount: true, systemRole: "suppliers", isActive: true, notes: "", createdAt: "2026-01-01", accountCategory: "suppliers", costCenter: "المشتريات" },
  { code: "3.2", name: "ضريبة القيمة المضافة", nameEn: "VAT Payable", type: "liability", nature: "credit", parentCode: "3", balance: 245000, isSystemAccount: true, systemRole: "tax_vat", isActive: true, notes: "", createdAt: "2026-01-01", accountCategory: "taxes", costCenter: "الإدارة" },
  { code: "3.3", name: "ضريبة الدخل المستحقة", nameEn: "Income Tax Payable", type: "liability", nature: "credit", parentCode: "3", balance: 180000, isSystemAccount: true, systemRole: "tax_income", isActive: true, notes: "", createdAt: "2026-01-01", accountCategory: "taxes", costCenter: "الإدارة" },
  { code: "3.4", name: "مصاريف مستحقة", nameEn: "Accrued Expenses", type: "liability", nature: "credit", parentCode: "3", balance: 150000, isSystemAccount: false, isActive: true, notes: "", createdAt: "2026-01-01", accountCategory: "general", costCenter: "الإدارة" },
  { code: "3.5", name: "شيكات برسم الدفع", nameEn: "Checks Payable", type: "liability", nature: "credit", parentCode: "3", balance: 420000, isSystemAccount: false, isActive: true, notes: "", createdAt: "2026-01-01", accountCategory: "suppliers", costCenter: "المشتريات" },
  { code: "3.6", name: "إيرادات مقدمة", nameEn: "Unearned Revenue", type: "liability", nature: "credit", parentCode: "3", balance: 95000, isSystemAccount: false, isActive: true, notes: "حجوزات عملاء", createdAt: "2026-01-01", accountCategory: "general", costCenter: "المبيعات" },

  // 4 - الخصوم طويلة الأجل
  { code: "4", name: "الخصوم طويلة الأجل", nameEn: "Long-term Liabilities", type: "long_liability", nature: "credit", parentCode: null, balance: 0, isSystemAccount: false, isActive: true, notes: "", createdAt: "2026-01-01", accountCategory: "general", costCenter: "عام" },
  { code: "4.1", name: "قروض بنكية", nameEn: "Bank Loans", type: "long_liability", nature: "credit", parentCode: "4", balance: 1500000, isSystemAccount: false, isActive: true, notes: "", createdAt: "2026-01-01", accountCategory: "banks", costCenter: "الإدارة" },
  { code: "4.2", name: "تسهيلات ائتمانية", nameEn: "Credit Facilities", type: "long_liability", nature: "credit", parentCode: "4", balance: 800000, isSystemAccount: false, isActive: true, notes: "", createdAt: "2026-01-01", accountCategory: "banks", costCenter: "الإدارة" },

  // 5 - حقوق الملكية
  { code: "5", name: "حقوق الملكية", nameEn: "Equity", type: "equity", nature: "credit", parentCode: null, balance: 0, isSystemAccount: false, isActive: true, notes: "", createdAt: "2026-01-01", accountCategory: "general", costCenter: "عام" },
  { code: "5.1", name: "رأس المال", nameEn: "Capital", type: "equity", nature: "credit", parentCode: "5", balance: 10000000, isSystemAccount: true, systemRole: "capital", isActive: true, notes: "", createdAt: "2026-01-01", accountCategory: "general", costCenter: "عام" },
  { code: "5.2", name: "المسحوبات", nameEn: "Drawings", type: "equity", nature: "debit", parentCode: "5", balance: 200000, isSystemAccount: false, isActive: true, notes: "", createdAt: "2026-01-01", accountCategory: "general", costCenter: "عام" },
  { code: "5.3", name: "الأرباح المحتجزة", nameEn: "Retained Earnings", type: "equity", nature: "credit", parentCode: "5", balance: 1350000, isSystemAccount: true, systemRole: "retained_earnings", isActive: true, notes: "", createdAt: "2026-01-01", accountCategory: "general", costCenter: "عام" },
  { code: "5.4", name: "احتياطي قانوني", nameEn: "Legal Reserve", type: "equity", nature: "credit", parentCode: "5", balance: 500000, isSystemAccount: false, isActive: true, notes: "", createdAt: "2026-01-01", accountCategory: "general", costCenter: "عام" },
  { code: "5.5", name: "أرباح العام الحالي", nameEn: "Current Year Profit", type: "equity", nature: "credit", parentCode: "5", balance: 0, isSystemAccount: false, isActive: true, notes: "", createdAt: "2026-01-01", accountCategory: "general", costCenter: "عام" },

  // 6 - الإيرادات
  { code: "6", name: "الإيرادات", nameEn: "Revenue", type: "revenue", nature: "credit", parentCode: null, balance: 0, isSystemAccount: false, isActive: true, notes: "", createdAt: "2026-01-01", accountCategory: "general", costCenter: "عام" },
  { code: "6.1", name: "مبيعات اسكوترات", nameEn: "Scooter Sales", type: "revenue", nature: "credit", parentCode: "6", balance: 4500000, isSystemAccount: true, systemRole: "sales", isActive: true, notes: "", createdAt: "2026-01-01", accountCategory: "general", costCenter: "المبيعات" },
  { code: "6.2", name: "مبيعات دراجات", nameEn: "Bicycle Sales", type: "revenue", nature: "credit", parentCode: "6", balance: 2200000, isSystemAccount: false, isActive: true, notes: "", createdAt: "2026-01-01", accountCategory: "general", costCenter: "المبيعات" },
  { code: "6.3", name: "مبيعات تروسيكلات", nameEn: "Tricycle Sales", type: "revenue", nature: "credit", parentCode: "6", balance: 1800000, isSystemAccount: false, isActive: true, notes: "", createdAt: "2026-01-01", accountCategory: "general", costCenter: "المبيعات" },
  { code: "6.4", name: "مبيعات قطع غيار", nameEn: "Spare Parts Sales", type: "revenue", nature: "credit", parentCode: "6", balance: 950000, isSystemAccount: false, isActive: true, notes: "", createdAt: "2026-01-01", accountCategory: "general", costCenter: "المبيعات" },
  { code: "6.5", name: "إيرادات صيانة", nameEn: "Maintenance Revenue", type: "revenue", nature: "credit", parentCode: "6", balance: 380000, isSystemAccount: false, isActive: true, notes: "", createdAt: "2026-01-01", accountCategory: "general", costCenter: "الصيانة" },
  { code: "6.6", name: "خصومات مسموح بها", nameEn: "Sales Discounts", type: "revenue", nature: "debit", parentCode: "6", balance: 350000, isSystemAccount: true, systemRole: "discount", isActive: true, notes: "", createdAt: "2026-01-01", accountCategory: "general", costCenter: "المبيعات" },
  { code: "6.7", name: "مردودات مبيعات", nameEn: "Sales Returns", type: "revenue", nature: "debit", parentCode: "6", balance: 120000, isSystemAccount: false, isActive: true, notes: "", createdAt: "2026-01-01", accountCategory: "general", costCenter: "المبيعات" },

  // 7 - تكلفة المبيعات
  { code: "7", name: "تكلفة المبيعات", nameEn: "Cost of Goods Sold", type: "cogs", nature: "debit", parentCode: null, balance: 0, isSystemAccount: false, isActive: true, notes: "", createdAt: "2026-01-01", accountCategory: "general", costCenter: "عام" },
  { code: "7.1", name: "تكلفة بضاعة مباعة", nameEn: "COGS", type: "cogs", nature: "debit", parentCode: "7", balance: 5800000, isSystemAccount: true, systemRole: "cogs", isActive: true, notes: "", createdAt: "2026-01-01", accountCategory: "general", costCenter: "المبيعات" },
  { code: "7.2", name: "مشتريات", nameEn: "Purchases", type: "cogs", nature: "debit", parentCode: "7", balance: 4200000, isSystemAccount: true, systemRole: "purchases", isActive: true, notes: "", createdAt: "2026-01-01", accountCategory: "general", costCenter: "المشتريات" },
  { code: "7.3", name: "مردودات مشتريات", nameEn: "Purchase Returns", type: "cogs", nature: "credit", parentCode: "7", balance: 180000, isSystemAccount: false, isActive: true, notes: "", createdAt: "2026-01-01", accountCategory: "general", costCenter: "المشتريات" },
  { code: "7.4", name: "تكلفة التجميع والمصنعية", nameEn: "Assembly Cost", type: "cogs", nature: "debit", parentCode: "7", balance: 420000, isSystemAccount: false, isActive: true, notes: "تكلفة تجميع الدراجات والاسكوترات", createdAt: "2026-01-01", accountCategory: "general", costCenter: "الإنتاج" },
  { code: "7.5", name: "مصاريف شحن ونولون", nameEn: "Freight Cost", type: "cogs", nature: "debit", parentCode: "7", balance: 380000, isSystemAccount: false, isActive: true, notes: "", createdAt: "2026-01-01", accountCategory: "general", costCenter: "المشتريات" },
  { code: "7.6", name: "رسوم جمركية", nameEn: "Customs Duties", type: "cogs", nature: "debit", parentCode: "7", balance: 620000, isSystemAccount: false, isActive: true, notes: "", createdAt: "2026-01-01", accountCategory: "general", costCenter: "المشتريات" },

  // 8 - المصروفات التشغيلية
  { code: "8", name: "المصروفات التشغيلية", nameEn: "Operating Expenses", type: "operating_expense", nature: "debit", parentCode: null, balance: 0, isSystemAccount: false, isActive: true, notes: "", createdAt: "2026-01-01", accountCategory: "general", costCenter: "عام" },
  { code: "8.1", name: "مصروفات تسويق وإعلان", nameEn: "Marketing", type: "operating_expense", nature: "debit", parentCode: "8", balance: 220000, isSystemAccount: false, isActive: true, notes: "", createdAt: "2026-01-01", accountCategory: "general", costCenter: "التسويق" },
  { code: "8.2", name: "عمولات مندوبين", nameEn: "Sales Commission", type: "operating_expense", nature: "debit", parentCode: "8", balance: 130000, isSystemAccount: false, isActive: true, notes: "", createdAt: "2026-01-01", accountCategory: "general", costCenter: "المبيعات" },
  { code: "8.3", name: "نقل وتوزيع", nameEn: "Distribution", type: "operating_expense", nature: "debit", parentCode: "8", balance: 110000, isSystemAccount: false, isActive: true, notes: "", createdAt: "2026-01-01", accountCategory: "general", costCenter: "النقل والتوزيع" },
  { code: "8.4", name: "صيانة معدات وسيارات", nameEn: "Equipment Maintenance", type: "operating_expense", nature: "debit", parentCode: "8", balance: 75000, isSystemAccount: false, isActive: true, notes: "", createdAt: "2026-01-01", accountCategory: "general", costCenter: "الصيانة" },
  { code: "8.5", name: "تأمينات", nameEn: "Insurance", type: "operating_expense", nature: "debit", parentCode: "8", balance: 60000, isSystemAccount: false, isActive: true, notes: "", createdAt: "2026-01-01", accountCategory: "general", costCenter: "عام" },

  // 9 - المصروفات الإدارية والعمومية
  { code: "9", name: "المصروفات الإدارية والعمومية", nameEn: "G&A Expenses", type: "admin_expense", nature: "debit", parentCode: null, balance: 0, isSystemAccount: false, isActive: true, notes: "", createdAt: "2026-01-01", accountCategory: "general", costCenter: "الإدارة" },
  { code: "9.1", name: "مرتبات وأجور", nameEn: "Salaries", type: "admin_expense", nature: "debit", parentCode: "9", balance: 1800000, isSystemAccount: true, systemRole: "salaries", isActive: true, notes: "", createdAt: "2026-01-01", accountCategory: "general", costCenter: "الموارد البشرية" },
  { code: "9.2", name: "إيجارات", nameEn: "Rent", type: "admin_expense", nature: "debit", parentCode: "9", balance: 360000, isSystemAccount: false, isActive: true, notes: "", createdAt: "2026-01-01", accountCategory: "general", costCenter: "الإدارة" },
  { code: "9.3", name: "كهرباء ومياه", nameEn: "Utilities", type: "admin_expense", nature: "debit", parentCode: "9", balance: 95000, isSystemAccount: false, isActive: true, notes: "", createdAt: "2026-01-01", accountCategory: "general", costCenter: "الإدارة" },
  { code: "9.4", name: "اتصالات وإنترنت", nameEn: "Telecom", type: "admin_expense", nature: "debit", parentCode: "9", balance: 48000, isSystemAccount: false, isActive: true, notes: "", createdAt: "2026-01-01", accountCategory: "general", costCenter: "الإدارة" },
  { code: "9.5", name: "مستلزمات مكتبية", nameEn: "Office Supplies", type: "admin_expense", nature: "debit", parentCode: "9", balance: 35000, isSystemAccount: false, isActive: true, notes: "", createdAt: "2026-01-01", accountCategory: "general", costCenter: "الإدارة" },
  { code: "9.6", name: "مصروفات قانونية", nameEn: "Legal Fees", type: "admin_expense", nature: "debit", parentCode: "9", balance: 80000, isSystemAccount: false, isActive: true, notes: "", createdAt: "2026-01-01", accountCategory: "general", costCenter: "الشؤون القانونية" },

  // 10 - حسابات أخرى
  { code: "10", name: "حسابات أخرى", nameEn: "Other Accounts", type: "other", nature: "debit", parentCode: null, balance: 0, isSystemAccount: false, isActive: true, notes: "", createdAt: "2026-01-01", accountCategory: "general", costCenter: "عام" },
  { code: "10.1", name: "فروق عملة", nameEn: "Currency Differences", type: "other", nature: "debit", parentCode: "10", balance: 45000, isSystemAccount: true, systemRole: "currency_diff", isActive: true, notes: "فروق تحويل العملات الأجنبية", createdAt: "2026-01-01", accountCategory: "general", costCenter: "الإدارة" },
  { code: "10.2", name: "إهلاك أصول", nameEn: "Depreciation Expense", type: "other", nature: "debit", parentCode: "10", balance: 140000, isSystemAccount: false, isActive: true, notes: "", createdAt: "2026-01-01", accountCategory: "general", costCenter: "عام" },
  { code: "10.3", name: "مصروفات بنكية", nameEn: "Bank Charges", type: "other", nature: "debit", parentCode: "10", balance: 25000, isSystemAccount: false, isActive: true, notes: "", createdAt: "2026-01-01", accountCategory: "banks", costCenter: "الإدارة" },
  { code: "10.4", name: "إيرادات أخرى", nameEn: "Other Income", type: "other", nature: "credit", parentCode: "10", balance: 85000, isSystemAccount: false, isActive: true, notes: "", createdAt: "2026-01-01", accountCategory: "general", costCenter: "عام" },
  { code: "10.5", name: "حسابات وسيطة", nameEn: "Clearing Accounts", type: "other", nature: "debit", parentCode: "10", balance: 0, isSystemAccount: false, isActive: true, notes: "حسابات مؤقتة للتسويات", createdAt: "2026-01-01", accountCategory: "general", costCenter: "عام" },
];

// Utility functions
export function getChildren(accounts: Account[], parentCode: string | null): Account[] {
  return accounts.filter(a => a.parentCode === parentCode).sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }));
}

export function getLevel(code: string): number {
  return code.split(".").length;
}

export function getAllDescendantCodes(accounts: Account[], parentCode: string): string[] {
  const children = accounts.filter(a => a.parentCode === parentCode);
  let codes: string[] = [];
  for (const child of children) {
    codes.push(child.code);
    codes = codes.concat(getAllDescendantCodes(accounts, child.code));
  }
  return codes;
}

export function calcGroupBalance(accounts: Account[], code: string): number {
  const children = accounts.filter(a => a.parentCode === code);
  if (children.length === 0) {
    return accounts.find(a => a.code === code)?.balance || 0;
  }
  return children.reduce((sum, c) => sum + calcGroupBalance(accounts, c.code), 0);
}

export function formatCurrency(n: number): string {
  const abs = Math.abs(n);
  const formatted = abs.toLocaleString("ar-EG");
  return `${n < 0 ? "-" : ""}${formatted} ج.م`;
}

export function generateNextCode(accounts: Account[], parentCode: string | null): string {
  const siblings = accounts.filter(a => a.parentCode === parentCode);
  if (parentCode === null) {
    const maxRoot = siblings.reduce((max, s) => Math.max(max, parseInt(s.code)), 0);
    return String(maxRoot + 1);
  }
  const maxSuffix = siblings.reduce((max, s) => {
    const parts = s.code.split(".");
    return Math.max(max, parseInt(parts[parts.length - 1]));
  }, 0);
  return parentCode + "." + String(maxSuffix + 1);
}
