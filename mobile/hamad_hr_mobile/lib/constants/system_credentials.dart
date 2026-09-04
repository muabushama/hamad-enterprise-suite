// بيانات النظام الأساسية + بيانات حساب المدير العام (Owner Admin).

const String kBrandTitleAr = 'أبناء محمد التمنه';
const String kBrandSubtitleAr = 'نظام الإدارة المتكامل';
const String kAppProductName = 'HR 2 Ver';
const String kFirebaseProjectId = 'gmarek-9b851';
const String kAppLogoAsset = 'assets/app_logo.png';

/// حساب المدير العام الوحيد المعتمد (يُجهَّز تلقائياً عند أول دخول ناجح).
const String kOwnerAdminEmail = 'pixel01tech@gmail.com';
const String kOwnerAdminPassword = 'P@ss4417';
const String kOwnerAdminDisplayName = 'المدير العام';

/// نطاق الحسابات الداخلية (يُستخدم اقتراحاً عند إنشاء حسابات HR/الموظفين).
const String kInternalEmailDomain = 'pxl.local';

/// مفاتيح صلاحيات HR (تُحفظ في users/{uid}.permissions كخريطة Boolean).
const Map<String, String> kHrPermissionLabels = {
  // الموارد البشرية
  'manageEmployees': 'الموظفون',
  'manageDepartments': 'الأقسام',
  'manageShifts': 'الشفتات',
  'manageLocations': 'أماكن العمل',
  'manageAttendance': 'الحضور والانصراف',
  'manageLeaves': 'الإجازات',
  'managePolicy': 'السياسة والعطل',
  'managePayroll': 'الرواتب',
  'manageTasks': 'المهام',
  'manageMessages': 'الرسائل',
  // ERP
  'manageWarehouses': 'المخازن والمخزون',
  'manageSales': 'المبيعات',
  'managePurchases': 'المشتريات',
  'manageFinance': 'المالية',
};

const List<String> kHrPermissionKeys = [
  'manageEmployees',
  'manageDepartments',
  'manageShifts',
  'manageLocations',
  'manageAttendance',
  'manageLeaves',
  'managePolicy',
  'managePayroll',
  'manageTasks',
  'manageMessages',
  'manageWarehouses',
  'manageSales',
  'managePurchases',
  'manageFinance',
];

/// العملات المعتمدة في كل نماذج النظام.
const Map<String, String> kCurrencyLabels = {
  'EGP': 'جنيه مصري (EGP)',
  'USD': 'دولار أمريكي (USD)',
  'EUR': 'يورو (EUR)',
  'SAR': 'ريال سعودي (SAR)',
  'AED': 'درهم إماراتي (AED)',
  'KWD': 'دينار كويتي (KWD)',
  'QAR': 'ريال قطري (QAR)',
  'BHD': 'دينار بحريني (BHD)',
  'GBP': 'جنيه إسترليني (GBP)',
  'CNY': 'يوان صيني (CNY)',
};

const List<String> kCurrencyCodes = [
  'EGP',
  'USD',
  'EUR',
  'SAR',
  'AED',
  'KWD',
  'QAR',
  'BHD',
  'GBP',
  'CNY',
];

String currencyLabel(String code) => kCurrencyLabels[code] ?? code;
