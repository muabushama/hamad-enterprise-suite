import 'package:flutter/material.dart';
import 'package:hamad_hr_mobile/models/app_user.dart';
import 'package:hamad_hr_mobile/theme/app_theme.dart';
import 'package:hamad_hr_mobile/ui/erp/generic_module_page.dart';

/// تعريف وحدات ERP (المخازن، المبيعات، المشتريات، المالية، ...).
/// كل وحدة تستخدم GenericModulePage مع حقول مخصصة.

class ErpModules {
  // ============================ المخازن ============================

  static Widget warehouses(UserProfile profile) => GenericModulePage(
        profile: profile,
        collectionName: 'warehouses',
        titleSingular: 'مخزن',
        titlePlural: 'إدارة المخازن',
        titleField: 'name',
        subtitleField: 'address',
        icon: Icons.warehouse_outlined,
        iconColor: AppPalette.warning,
        iconBg: AppPalette.tintOrange,
        permissionKey: 'manageWarehouses',
        codePrefix: 'MK',
        includeYearInCode: true,
        fields: const [
          ModuleField(key: 'name', label: 'اسم المخزن', required: true),
          ModuleField(key: 'address', label: 'العنوان'),
          ModuleField(
              key: 'manager', label: 'المسؤول', hint: 'اسم مسؤول المخزن'),
          ModuleField(key: 'phone', label: 'الهاتف'),
          ModuleField(
              key: 'notes',
              label: 'ملاحظات',
              maxLines: 3,
              hint: 'أي ملاحظات إضافية'),
        ],
      );

  static Widget inventory(UserProfile profile) => GenericModulePage(
        profile: profile,
        collectionName: 'inventory_items',
        titleSingular: 'عنصر مخزون',
        titlePlural: 'المخزون',
        titleField: 'name',
        subtitleField: 'sku',
        icon: Icons.inventory_2_outlined,
        iconColor: AppPalette.primary,
        iconBg: AppPalette.tintBlue,
        permissionKey: 'manageWarehouses',
        fields: const [
          ModuleField(key: 'name', label: 'اسم المنتج', required: true),
          ModuleField(key: 'sku', label: 'SKU / كود المنتج'),
          ModuleField(
              key: 'warehouseCode', label: 'كود المخزن', hint: 'مثل MK126'),
          ModuleField(
              key: 'quantity',
              label: 'الكمية',
              keyboardType: TextInputType.number),
          ModuleField(
              key: 'unitPrice',
              label: 'سعر الوحدة',
              keyboardType: TextInputType.number,
              prefix: 'ج.م '),
          ModuleField(key: 'unit', label: 'الوحدة', hint: 'قطعة / كرتونة …'),
        ],
      );

  static Widget receipts(UserProfile profile) => GenericModulePage(
        profile: profile,
        collectionName: 'receipt_vouchers',
        titleSingular: 'إذن استلام',
        titlePlural: 'أذون الاستلام',
        titleField: 'reference',
        subtitleField: 'supplier',
        icon: Icons.receipt_long_outlined,
        iconColor: AppPalette.success,
        iconBg: AppPalette.tintGreen,
        permissionKey: 'manageWarehouses',
        codePrefix: 'RV',
        includeYearInCode: true,
        fields: const [
          ModuleField(key: 'reference', label: 'المرجع', required: true),
          ModuleField(key: 'supplier', label: 'المورد'),
          ModuleField(key: 'warehouseCode', label: 'المخزن'),
          ModuleField(key: 'date', label: 'التاريخ', hint: 'YYYY-MM-DD'),
          ModuleField(
              key: 'totalAmount',
              label: 'الإجمالي',
              keyboardType: TextInputType.number,
              prefix: 'ج.م '),
          ModuleField(key: 'notes', label: 'ملاحظات', maxLines: 2),
        ],
      );

  static Widget issues(UserProfile profile) => GenericModulePage(
        profile: profile,
        collectionName: 'issue_vouchers',
        titleSingular: 'إذن صرف',
        titlePlural: 'أذون الصرف',
        titleField: 'reference',
        subtitleField: 'recipient',
        icon: Icons.outbox_outlined,
        iconColor: AppPalette.destructive,
        iconBg: AppPalette.tintRed,
        permissionKey: 'manageWarehouses',
        codePrefix: 'IV',
        includeYearInCode: true,
        fields: const [
          ModuleField(key: 'reference', label: 'المرجع', required: true),
          ModuleField(key: 'recipient', label: 'المستلم'),
          ModuleField(key: 'warehouseCode', label: 'المخزن'),
          ModuleField(key: 'date', label: 'التاريخ', hint: 'YYYY-MM-DD'),
          ModuleField(key: 'reason', label: 'السبب'),
          ModuleField(key: 'notes', label: 'ملاحظات', maxLines: 2),
        ],
      );

  static Widget transfers(UserProfile profile) => GenericModulePage(
        profile: profile,
        collectionName: 'stock_transfers',
        titleSingular: 'نقل بضاعة',
        titlePlural: 'نقل البضاعة',
        titleField: 'reference',
        subtitleField: 'fromWarehouse',
        icon: Icons.swap_horiz_outlined,
        iconColor: AppPalette.info,
        iconBg: AppPalette.tintCyan,
        permissionKey: 'manageWarehouses',
        codePrefix: 'TR',
        includeYearInCode: true,
        fields: const [
          ModuleField(key: 'reference', label: 'المرجع', required: true),
          ModuleField(key: 'fromWarehouse', label: 'من مخزن'),
          ModuleField(key: 'toWarehouse', label: 'إلى مخزن'),
          ModuleField(key: 'date', label: 'التاريخ', hint: 'YYYY-MM-DD'),
          ModuleField(key: 'notes', label: 'ملاحظات', maxLines: 2),
        ],
      );

  static Widget stockCount(UserProfile profile) => GenericModulePage(
        profile: profile,
        collectionName: 'stock_counts',
        titleSingular: 'جرد',
        titlePlural: 'الجرد',
        titleField: 'warehouseCode',
        subtitleField: 'date',
        icon: Icons.fact_check_outlined,
        iconColor: AppPalette.purple,
        iconBg: AppPalette.tintPurple,
        permissionKey: 'manageWarehouses',
        codePrefix: 'SC',
        includeYearInCode: true,
        fields: const [
          ModuleField(
              key: 'warehouseCode',
              label: 'المخزن المراد جرده',
              required: true,
              hint: 'مثل MK126'),
          ModuleField(key: 'date', label: 'تاريخ الجرد', hint: 'YYYY-MM-DD'),
          ModuleField(key: 'auditor', label: 'المسؤول'),
          ModuleField(
              key: 'status',
              label: 'الحالة',
              options: ['مفتوح', 'قيد التنفيذ', 'مغلق']),
          ModuleField(key: 'notes', label: 'ملاحظات', maxLines: 3),
        ],
      );

  static Widget catalog(UserProfile profile) => GenericModulePage(
        profile: profile,
        collectionName: 'product_catalog',
        titleSingular: 'منتج',
        titlePlural: 'كتالوج المنتجات',
        titleField: 'name',
        subtitleField: 'category',
        icon: Icons.category_outlined,
        iconColor: AppPalette.purple,
        iconBg: AppPalette.tintPurple,
        permissionKey: 'manageWarehouses',
        fields: const [
          ModuleField(key: 'name', label: 'اسم المنتج', required: true),
          ModuleField(key: 'category', label: 'الفئة'),
          ModuleField(key: 'sku', label: 'SKU'),
          ModuleField(key: 'barcode', label: 'الباركود'),
          ModuleField(
              key: 'price',
              label: 'السعر',
              keyboardType: TextInputType.number,
              prefix: 'ج.م '),
          ModuleField(key: 'description', label: 'الوصف', maxLines: 3),
        ],
      );

  static Widget serials(UserProfile profile) => GenericModulePage(
        profile: profile,
        collectionName: 'serial_numbers',
        titleSingular: 'رقم تسلسلي',
        titlePlural: 'الأرقام التسلسلية',
        titleField: 'serial',
        subtitleField: 'productName',
        icon: Icons.qr_code_2_outlined,
        iconColor: AppPalette.onSurface,
        iconBg: AppPalette.mutedSoft,
        permissionKey: 'manageWarehouses',
        fields: const [
          ModuleField(key: 'serial', label: 'الرقم التسلسلي', required: true),
          ModuleField(key: 'productName', label: 'المنتج'),
          ModuleField(key: 'warehouseCode', label: 'المخزن'),
          ModuleField(
              key: 'status',
              label: 'الحالة',
              options: ['متاح', 'مباع', 'محجوز', 'مرتجع']),
        ],
      );

  // ============================ المبيعات ============================

  static Widget salesInvoices(UserProfile profile) => GenericModulePage(
        profile: profile,
        collectionName: 'sales_invoices',
        titleSingular: 'فاتورة بيع',
        titlePlural: 'فواتير البيع',
        titleField: 'invoiceNumber',
        subtitleField: 'customer',
        icon: Icons.point_of_sale_outlined,
        iconColor: AppPalette.success,
        iconBg: AppPalette.tintGreen,
        permissionKey: 'manageSales',
        codePrefix: 'INV',
        includeYearInCode: true,
        fields: const [
          ModuleField(
              key: 'invoiceNumber', label: 'رقم الفاتورة', required: true),
          ModuleField(key: 'customer', label: 'العميل'),
          ModuleField(key: 'date', label: 'التاريخ', hint: 'YYYY-MM-DD'),
          ModuleField(
              key: 'totalAmount',
              label: 'الإجمالي',
              keyboardType: TextInputType.number,
              prefix: 'ج.م '),
          ModuleField(
              key: 'status',
              label: 'الحالة',
              options: ['مدفوع', 'قيد الدفع', 'متأخر', 'ملغي']),
          ModuleField(key: 'notes', label: 'ملاحظات', maxLines: 2),
        ],
      );

  static Widget customers(UserProfile profile) => GenericModulePage(
        profile: profile,
        collectionName: 'customers',
        titleSingular: 'عميل',
        titlePlural: 'العملاء',
        titleField: 'name',
        subtitleField: 'phone',
        icon: Icons.people_outline,
        iconColor: AppPalette.info,
        iconBg: AppPalette.tintCyan,
        permissionKey: 'manageSales',
        fields: const [
          ModuleField(key: 'name', label: 'اسم العميل', required: true),
          ModuleField(key: 'phone', label: 'الهاتف'),
          ModuleField(key: 'email', label: 'البريد الإلكتروني'),
          ModuleField(key: 'address', label: 'العنوان'),
          ModuleField(key: 'taxNumber', label: 'الرقم الضريبي'),
          ModuleField(key: 'notes', label: 'ملاحظات', maxLines: 2),
        ],
      );

  static Widget quotes(UserProfile profile) => GenericModulePage(
        profile: profile,
        collectionName: 'sales_quotes',
        titleSingular: 'عرض سعر',
        titlePlural: 'عروض الأسعار',
        titleField: 'reference',
        subtitleField: 'customer',
        icon: Icons.description_outlined,
        iconColor: AppPalette.warning,
        iconBg: AppPalette.tintOrange,
        permissionKey: 'manageSales',
        codePrefix: 'QT',
        includeYearInCode: true,
        fields: const [
          ModuleField(key: 'reference', label: 'المرجع', required: true),
          ModuleField(key: 'customer', label: 'العميل'),
          ModuleField(key: 'date', label: 'التاريخ', hint: 'YYYY-MM-DD'),
          ModuleField(
              key: 'validUntil', label: 'سار حتى', hint: 'YYYY-MM-DD'),
          ModuleField(
              key: 'totalAmount',
              label: 'الإجمالي',
              keyboardType: TextInputType.number,
              prefix: 'ج.م '),
          ModuleField(
              key: 'status',
              label: 'الحالة',
              options: ['مسودة', 'مُرسل', 'مقبول', 'مرفوض']),
        ],
      );

  static Widget returns(UserProfile profile) => GenericModulePage(
        profile: profile,
        collectionName: 'sales_returns',
        titleSingular: 'مرتجع',
        titlePlural: 'المرتجعات',
        titleField: 'reference',
        subtitleField: 'customer',
        icon: Icons.assignment_return_outlined,
        iconColor: AppPalette.destructive,
        iconBg: AppPalette.tintRed,
        permissionKey: 'manageSales',
        codePrefix: 'RT',
        includeYearInCode: true,
        fields: const [
          ModuleField(key: 'reference', label: 'المرجع', required: true),
          ModuleField(key: 'customer', label: 'العميل'),
          ModuleField(
              key: 'originalInvoice', label: 'الفاتورة الأصلية'),
          ModuleField(key: 'date', label: 'التاريخ', hint: 'YYYY-MM-DD'),
          ModuleField(
              key: 'totalAmount',
              label: 'القيمة',
              keyboardType: TextInputType.number,
              prefix: 'ج.م '),
          ModuleField(key: 'reason', label: 'السبب', maxLines: 2),
        ],
      );

  static Widget installments(UserProfile profile) => GenericModulePage(
        profile: profile,
        collectionName: 'installments',
        titleSingular: 'تقسيط',
        titlePlural: 'التقسيط',
        titleField: 'customer',
        subtitleField: 'invoiceNumber',
        icon: Icons.calendar_view_month_outlined,
        iconColor: AppPalette.purple,
        iconBg: AppPalette.tintPurple,
        permissionKey: 'manageSales',
        fields: const [
          ModuleField(key: 'customer', label: 'العميل', required: true),
          ModuleField(key: 'invoiceNumber', label: 'الفاتورة'),
          ModuleField(
              key: 'totalAmount',
              label: 'الإجمالي',
              keyboardType: TextInputType.number,
              prefix: 'ج.م '),
          ModuleField(
              key: 'paidAmount',
              label: 'المدفوع',
              keyboardType: TextInputType.number,
              prefix: 'ج.م '),
          ModuleField(
              key: 'remainingAmount',
              label: 'المتبقي',
              keyboardType: TextInputType.number,
              prefix: 'ج.م '),
          ModuleField(key: 'numberOfInstallments', label: 'عدد الأقساط'),
          ModuleField(key: 'nextDueDate', label: 'القسط التالي'),
        ],
      );

  static Widget cheques(UserProfile profile) => GenericModulePage(
        profile: profile,
        collectionName: 'cheques',
        titleSingular: 'شيك',
        titlePlural: 'الشيكات',
        titleField: 'chequeNumber',
        subtitleField: 'beneficiary',
        icon: Icons.receipt_outlined,
        iconColor: AppPalette.warning,
        iconBg: AppPalette.tintOrange,
        permissionKey: 'manageSales',
        fields: const [
          ModuleField(key: 'chequeNumber', label: 'رقم الشيك', required: true),
          ModuleField(key: 'beneficiary', label: 'المستفيد'),
          ModuleField(key: 'bank', label: 'البنك'),
          ModuleField(key: 'dueDate', label: 'تاريخ الاستحقاق'),
          ModuleField(
              key: 'amount',
              label: 'المبلغ',
              keyboardType: TextInputType.number,
              prefix: 'ج.م '),
          ModuleField(
              key: 'status',
              label: 'الحالة',
              options: ['مستلم', 'مودع', 'محصّل', 'مرتجع']),
        ],
      );

  // ============================ المشتريات ============================

  static Widget purchaseInvoices(UserProfile profile) => GenericModulePage(
        profile: profile,
        collectionName: 'purchase_invoices',
        titleSingular: 'فاتورة شراء',
        titlePlural: 'فواتير الشراء',
        titleField: 'invoiceNumber',
        subtitleField: 'supplier',
        icon: Icons.shopping_cart_outlined,
        iconColor: AppPalette.info,
        iconBg: AppPalette.tintCyan,
        permissionKey: 'managePurchases',
        codePrefix: 'PI',
        includeYearInCode: true,
        fields: const [
          ModuleField(
              key: 'invoiceNumber', label: 'رقم الفاتورة', required: true),
          ModuleField(key: 'supplier', label: 'المورد'),
          ModuleField(key: 'date', label: 'التاريخ'),
          ModuleField(
              key: 'totalAmount',
              label: 'الإجمالي',
              keyboardType: TextInputType.number,
              prefix: 'ج.م '),
          ModuleField(
              key: 'status',
              label: 'الحالة',
              options: ['مدفوع', 'قيد الدفع', 'متأخر']),
        ],
      );

  static Widget suppliers(UserProfile profile) => GenericModulePage(
        profile: profile,
        collectionName: 'suppliers',
        titleSingular: 'مورد',
        titlePlural: 'الموردون',
        titleField: 'name',
        subtitleField: 'phone',
        icon: Icons.local_shipping_outlined,
        iconColor: AppPalette.warning,
        iconBg: AppPalette.tintOrange,
        permissionKey: 'managePurchases',
        fields: const [
          ModuleField(key: 'name', label: 'اسم المورد', required: true),
          ModuleField(key: 'phone', label: 'الهاتف'),
          ModuleField(key: 'email', label: 'البريد الإلكتروني'),
          ModuleField(key: 'address', label: 'العنوان'),
          ModuleField(key: 'taxNumber', label: 'الرقم الضريبي'),
        ],
      );

  static Widget shipments(UserProfile profile) => GenericModulePage(
        profile: profile,
        collectionName: 'shipments',
        titleSingular: 'شحنة',
        titlePlural: 'الشحنات',
        titleField: 'trackingNumber',
        subtitleField: 'origin',
        icon: Icons.flight_outlined,
        iconColor: AppPalette.info,
        iconBg: AppPalette.tintCyan,
        permissionKey: 'managePurchases',
        fields: const [
          ModuleField(
              key: 'trackingNumber', label: 'رقم التتبع', required: true),
          ModuleField(key: 'origin', label: 'المصدر'),
          ModuleField(key: 'destination', label: 'الوجهة'),
          ModuleField(key: 'carrier', label: 'الناقل'),
          ModuleField(key: 'eta', label: 'موعد الوصول'),
          ModuleField(
              key: 'status',
              label: 'الحالة',
              options: ['قيد الإعداد', 'في الطريق', 'وصلت', 'متأخرة']),
        ],
      );

  static Widget customs(UserProfile profile) => GenericModulePage(
        profile: profile,
        collectionName: 'customs_records',
        titleSingular: 'بيان جمركي',
        titlePlural: 'الجمارك',
        titleField: 'declarationNumber',
        subtitleField: 'shipment',
        icon: Icons.airplane_ticket_outlined,
        iconColor: AppPalette.purple,
        iconBg: AppPalette.tintPurple,
        permissionKey: 'managePurchases',
        fields: const [
          ModuleField(
              key: 'declarationNumber', label: 'رقم البيان', required: true),
          ModuleField(key: 'shipment', label: 'الشحنة'),
          ModuleField(key: 'customsOffice', label: 'الجمرك'),
          ModuleField(
              key: 'duties',
              label: 'الرسوم',
              keyboardType: TextInputType.number,
              prefix: 'ج.م '),
          ModuleField(
              key: 'status',
              label: 'الحالة',
              options: ['قيد المراجعة', 'مفرّج', 'مرفوض']),
        ],
      );

  static Widget letterOfCredit(UserProfile profile) => GenericModulePage(
        profile: profile,
        collectionName: 'letters_of_credit',
        titleSingular: 'خطاب اعتماد',
        titlePlural: 'خطابات الاعتماد',
        titleField: 'lcNumber',
        subtitleField: 'beneficiary',
        icon: Icons.payments_outlined,
        iconColor: AppPalette.success,
        iconBg: AppPalette.tintGreen,
        permissionKey: 'managePurchases',
        fields: const [
          ModuleField(key: 'lcNumber', label: 'رقم خطاب الاعتماد', required: true),
          ModuleField(key: 'beneficiary', label: 'المستفيد'),
          ModuleField(key: 'bank', label: 'البنك'),
          ModuleField(
              key: 'amount',
              label: 'القيمة',
              keyboardType: TextInputType.number,
              prefix: 'USD '),
          ModuleField(key: 'expiryDate', label: 'تاريخ الانتهاء'),
        ],
      );

  // ============================ المالية ============================

  static Widget treasury(UserProfile profile) => GenericModulePage(
        profile: profile,
        collectionName: 'treasury_transactions',
        titleSingular: 'حركة خزينة',
        titlePlural: 'الخزينة',
        titleField: 'reference',
        subtitleField: 'description',
        icon: Icons.account_balance_wallet_outlined,
        iconColor: AppPalette.success,
        iconBg: AppPalette.tintGreen,
        permissionKey: 'manageFinance',
        codePrefix: 'TX',
        includeYearInCode: true,
        fields: const [
          ModuleField(key: 'reference', label: 'المرجع', required: true),
          ModuleField(key: 'description', label: 'الوصف'),
          ModuleField(
              key: 'type',
              label: 'النوع',
              options: ['إيداع', 'صرف', 'تحويل']),
          ModuleField(
              key: 'amount',
              label: 'المبلغ',
              keyboardType: TextInputType.number,
              prefix: 'ج.م '),
          ModuleField(key: 'date', label: 'التاريخ'),
        ],
      );

  static Widget accounts(UserProfile profile) => GenericModulePage(
        profile: profile,
        collectionName: 'chart_of_accounts',
        titleSingular: 'حساب',
        titlePlural: 'دليل الحسابات',
        titleField: 'name',
        subtitleField: 'accountNumber',
        icon: Icons.account_tree_outlined,
        iconColor: AppPalette.primary,
        iconBg: AppPalette.tintBlue,
        permissionKey: 'manageFinance',
        fields: const [
          ModuleField(key: 'name', label: 'اسم الحساب', required: true),
          ModuleField(key: 'accountNumber', label: 'رقم الحساب'),
          ModuleField(
              key: 'type',
              label: 'النوع',
              options: ['أصل', 'خصم', 'حقوق ملكية', 'إيراد', 'مصروف']),
          ModuleField(
              key: 'balance',
              label: 'الرصيد',
              keyboardType: TextInputType.number,
              prefix: 'ج.م '),
        ],
      );

  static Widget expenses(UserProfile profile) => GenericModulePage(
        profile: profile,
        collectionName: 'expenses',
        titleSingular: 'مصروف',
        titlePlural: 'المصروفات',
        titleField: 'description',
        subtitleField: 'category',
        icon: Icons.attach_money_outlined,
        iconColor: AppPalette.destructive,
        iconBg: AppPalette.tintRed,
        permissionKey: 'manageFinance',
        fields: const [
          ModuleField(key: 'description', label: 'الوصف', required: true),
          ModuleField(key: 'category', label: 'الفئة'),
          ModuleField(
              key: 'amount',
              label: 'المبلغ',
              keyboardType: TextInputType.number,
              prefix: 'ج.م '),
          ModuleField(key: 'date', label: 'التاريخ'),
          ModuleField(key: 'paidBy', label: 'دُفع بواسطة'),
          ModuleField(key: 'notes', label: 'ملاحظات', maxLines: 2),
        ],
      );

  static Widget financialReports(UserProfile profile) => GenericModulePage(
        profile: profile,
        collectionName: 'financial_reports',
        titleSingular: 'تقرير مالي',
        titlePlural: 'التقارير المالية',
        titleField: 'title',
        subtitleField: 'period',
        icon: Icons.pie_chart_outline_outlined,
        iconColor: AppPalette.purple,
        iconBg: AppPalette.tintPurple,
        permissionKey: 'manageFinance',
        fields: const [
          ModuleField(key: 'title', label: 'عنوان التقرير', required: true),
          ModuleField(
              key: 'type',
              label: 'النوع',
              options: ['ميزانية', 'أرباح وخسائر', 'تدفقات نقدية', 'مراجعة']),
          ModuleField(key: 'period', label: 'الفترة', hint: 'مثال: Q1 2026'),
          ModuleField(key: 'preparedBy', label: 'أعدّه'),
          ModuleField(key: 'notes', label: 'ملاحظات', maxLines: 3),
        ],
      );

  static Widget journalEntries(UserProfile profile) => GenericModulePage(
        profile: profile,
        collectionName: 'journal_entries',
        titleSingular: 'قيد محاسبي',
        titlePlural: 'القيود المحاسبية',
        titleField: 'entryNumber',
        subtitleField: 'description',
        icon: Icons.book_outlined,
        iconColor: AppPalette.onSurface,
        iconBg: AppPalette.mutedSoft,
        permissionKey: 'manageFinance',
        codePrefix: 'JE',
        includeYearInCode: true,
        fields: const [
          ModuleField(key: 'entryNumber', label: 'رقم القيد', required: true),
          ModuleField(key: 'date', label: 'التاريخ'),
          ModuleField(key: 'description', label: 'الوصف', maxLines: 2),
          ModuleField(key: 'debitAccount', label: 'حساب مدين'),
          ModuleField(key: 'creditAccount', label: 'حساب دائن'),
          ModuleField(
              key: 'amount',
              label: 'المبلغ',
              keyboardType: TextInputType.number,
              prefix: 'ج.م '),
        ],
      );

  // ============================ أخرى ============================

  static Widget support(UserProfile profile) => GenericModulePage(
        profile: profile,
        collectionName: 'support_tickets',
        titleSingular: 'تذكرة دعم',
        titlePlural: 'الدعم الفني',
        titleField: 'title',
        subtitleField: 'requester',
        icon: Icons.headset_mic_outlined,
        iconColor: AppPalette.info,
        iconBg: AppPalette.tintCyan,
        codePrefix: 'TK',
        includeYearInCode: true,
        fields: const [
          ModuleField(key: 'title', label: 'العنوان', required: true),
          ModuleField(key: 'requester', label: 'مقدم الطلب'),
          ModuleField(key: 'description', label: 'الوصف', maxLines: 4),
          ModuleField(
              key: 'priority',
              label: 'الأولوية',
              options: ['منخفضة', 'عادية', 'عالية', 'عاجلة']),
          ModuleField(
              key: 'status',
              label: 'الحالة',
              options: ['مفتوحة', 'قيد المعالجة', 'مغلقة']),
        ],
      );

  static Widget maintenance(UserProfile profile) => GenericModulePage(
        profile: profile,
        collectionName: 'maintenance_logs',
        titleSingular: 'صيانة',
        titlePlural: 'الصيانة',
        titleField: 'asset',
        subtitleField: 'date',
        icon: Icons.build_outlined,
        iconColor: AppPalette.warning,
        iconBg: AppPalette.tintOrange,
        fields: const [
          ModuleField(key: 'asset', label: 'الأصل/المعدة', required: true),
          ModuleField(key: 'date', label: 'تاريخ الصيانة'),
          ModuleField(
              key: 'type',
              label: 'النوع',
              options: ['دورية', 'طارئة', 'وقائية']),
          ModuleField(key: 'technician', label: 'الفني'),
          ModuleField(
              key: 'cost',
              label: 'التكلفة',
              keyboardType: TextInputType.number,
              prefix: 'ج.م '),
          ModuleField(key: 'notes', label: 'ملاحظات', maxLines: 3),
        ],
      );

  static Widget realEstate(UserProfile profile) => GenericModulePage(
        profile: profile,
        collectionName: 'real_estate',
        titleSingular: 'عقار',
        titlePlural: 'العقارات',
        titleField: 'name',
        subtitleField: 'address',
        icon: Icons.apartment_outlined,
        iconColor: AppPalette.purple,
        iconBg: AppPalette.tintPurple,
        fields: const [
          ModuleField(key: 'name', label: 'اسم العقار', required: true),
          ModuleField(key: 'address', label: 'العنوان'),
          ModuleField(
              key: 'type',
              label: 'النوع',
              options: ['سكني', 'تجاري', 'إداري', 'أرض']),
          ModuleField(key: 'area', label: 'المساحة'),
          ModuleField(
              key: 'value',
              label: 'القيمة التقديرية',
              keyboardType: TextInputType.number,
              prefix: 'ج.م '),
          ModuleField(
              key: 'status',
              label: 'الحالة',
              options: ['مملوك', 'مؤجر', 'معروض للبيع']),
        ],
      );

  static Widget assets(UserProfile profile) => GenericModulePage(
        profile: profile,
        collectionName: 'assets',
        titleSingular: 'أصل',
        titlePlural: 'الأصول',
        titleField: 'name',
        subtitleField: 'category',
        icon: Icons.computer_outlined,
        iconColor: AppPalette.primary,
        iconBg: AppPalette.tintBlue,
        fields: const [
          ModuleField(key: 'name', label: 'الأصل', required: true),
          ModuleField(key: 'category', label: 'الفئة'),
          ModuleField(
              key: 'value',
              label: 'القيمة',
              keyboardType: TextInputType.number,
              prefix: 'ج.م '),
          ModuleField(key: 'purchaseDate', label: 'تاريخ الشراء'),
          ModuleField(key: 'assignedTo', label: 'مُسلَّم لـ'),
        ],
      );

  static Widget legalCases(UserProfile profile) => GenericModulePage(
        profile: profile,
        collectionName: 'legal_cases',
        titleSingular: 'قضية',
        titlePlural: 'القضايا القانونية',
        titleField: 'caseNumber',
        subtitleField: 'title',
        icon: Icons.gavel_outlined,
        iconColor: AppPalette.destructive,
        iconBg: AppPalette.tintRed,
        fields: const [
          ModuleField(key: 'caseNumber', label: 'رقم القضية', required: true),
          ModuleField(key: 'title', label: 'الموضوع'),
          ModuleField(key: 'court', label: 'المحكمة'),
          ModuleField(key: 'lawyer', label: 'المحامي'),
          ModuleField(
              key: 'status',
              label: 'الحالة',
              options: ['متداولة', 'منتهية', 'معلقة']),
          ModuleField(key: 'nextHearing', label: 'الجلسة القادمة'),
          ModuleField(key: 'notes', label: 'ملاحظات', maxLines: 3),
        ],
      );

  // ============================ الإدارة ============================

  static Widget auditLog(UserProfile profile) => GenericModulePage(
        profile: profile,
        collectionName: 'audit_log',
        titleSingular: 'حدث',
        titlePlural: 'سجل التدقيق',
        titleField: 'action',
        subtitleField: 'actor',
        icon: Icons.history_outlined,
        iconColor: AppPalette.muted,
        iconBg: AppPalette.mutedSoft,
        fields: const [
          ModuleField(key: 'action', label: 'الحدث', required: true),
          ModuleField(key: 'actor', label: 'المنفّذ'),
          ModuleField(key: 'target', label: 'الهدف'),
          ModuleField(key: 'timestamp', label: 'الوقت'),
          ModuleField(key: 'details', label: 'تفاصيل', maxLines: 3),
        ],
      );
}
