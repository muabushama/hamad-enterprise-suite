import 'package:flutter/material.dart';
import 'package:hamad_hr_mobile/constants/system_credentials.dart';
import 'package:hamad_hr_mobile/models/app_user.dart';
import 'package:hamad_hr_mobile/services/auth_controller.dart';
import 'package:hamad_hr_mobile/theme/app_theme.dart';
import 'package:hamad_hr_mobile/ui/erp/erp_modules.dart';
import 'package:hamad_hr_mobile/ui/home/dashboard_page.dart';
import 'package:hamad_hr_mobile/ui/hr/attendance_page.dart';
import 'package:hamad_hr_mobile/ui/hr/departments_page.dart';
import 'package:hamad_hr_mobile/ui/hr/employee_detail_page.dart';
import 'package:hamad_hr_mobile/ui/hr/employees_page.dart';
import 'package:hamad_hr_mobile/ui/hr/hr_policy_page.dart';
import 'package:hamad_hr_mobile/ui/hr/leaves_page.dart';
import 'package:hamad_hr_mobile/ui/hr/locations_page.dart';
import 'package:hamad_hr_mobile/ui/hr/messages_page.dart';
import 'package:hamad_hr_mobile/ui/hr/payroll_page.dart';
import 'package:hamad_hr_mobile/ui/hr/shifts_page.dart';
import 'package:hamad_hr_mobile/ui/hr/tasks_page.dart';
import 'package:hamad_hr_mobile/ui/settings/settings_page.dart';
import 'package:provider/provider.dart';

/// مفتاح هوية الصفحة (يُستخدم في الراوتنج بـ String موحّد).
class _Route {
  static const dashboard = 'dashboard';
  static const employees = 'employees';
  static const departments = 'departments';
  static const shifts = 'shifts';
  static const locations = 'locations';
  static const attendance = 'attendance';
  static const leaves = 'leaves';
  static const hrPolicy = 'hrPolicy';
  static const payroll = 'payroll';
  static const tasks = 'tasks';
  static const messages = 'messages';
  static const settings = 'settings';
  // المخازن
  static const warehouses = 'warehouses';
  static const inventory = 'inventory';
  static const receipts = 'receipts';
  static const issues = 'issues';
  static const transfers = 'transfers';
  static const stockCount = 'stockCount';
  static const catalog = 'catalog';
  static const serials = 'serials';
  // المبيعات
  static const salesInvoices = 'salesInvoices';
  static const customers = 'customers';
  static const quotes = 'quotes';
  static const returns = 'returns';
  static const installments = 'installments';
  static const cheques = 'cheques';
  // المشتريات
  static const purchaseInvoices = 'purchaseInvoices';
  static const suppliers = 'suppliers';
  static const shipments = 'shipments';
  static const customs = 'customs';
  static const lcs = 'lcs';
  // المالية
  static const treasury = 'treasury';
  static const accounts = 'accounts';
  static const expenses = 'expenses';
  static const financialReports = 'financialReports';
  static const journalEntries = 'journalEntries';
  // أخرى
  static const support = 'support';
  static const maintenance = 'maintenance';
  static const realEstate = 'realEstate';
  static const assets = 'assets';
  static const legalCases = 'legalCases';
  static const auditLog = 'auditLog';
}

class MainShell extends StatefulWidget {
  const MainShell({super.key, required this.profile});

  final UserProfile profile;

  @override
  State<MainShell> createState() => _MainShellState();
}

class _MainShellState extends State<MainShell> {
  String _route = _Route.dashboard;

  String _titleOf(String r) {
    switch (r) {
      case _Route.dashboard:
        return 'الرئيسية';
      case _Route.employees:
        return 'الموظفون';
      case _Route.departments:
        return 'الأقسام';
      case _Route.shifts:
        return 'الشفتات';
      case _Route.locations:
        return 'أماكن العمل';
      case _Route.attendance:
        return 'الحضور والانصراف';
      case _Route.leaves:
        return 'الإجازات';
      case _Route.hrPolicy:
        return 'السياسة والعطل';
      case _Route.payroll:
        return 'الرواتب';
      case _Route.tasks:
        return 'المهام';
      case _Route.messages:
        return 'الرسائل';
      case _Route.settings:
        return 'الإعدادات';
      case _Route.warehouses:
        return 'إدارة المخازن';
      case _Route.inventory:
        return 'المخزون';
      case _Route.receipts:
        return 'أذون الاستلام';
      case _Route.issues:
        return 'أذون الصرف';
      case _Route.transfers:
        return 'نقل البضاعة';
      case _Route.stockCount:
        return 'الجرد';
      case _Route.catalog:
        return 'كتالوج المنتجات';
      case _Route.serials:
        return 'الأرقام التسلسلية';
      case _Route.salesInvoices:
        return 'فواتير البيع';
      case _Route.customers:
        return 'العملاء';
      case _Route.quotes:
        return 'العروض';
      case _Route.returns:
        return 'المرتجعات';
      case _Route.installments:
        return 'التقسيط';
      case _Route.cheques:
        return 'الشيكات';
      case _Route.purchaseInvoices:
        return 'فواتير الشراء';
      case _Route.suppliers:
        return 'الموردون';
      case _Route.shipments:
        return 'الشحنات';
      case _Route.customs:
        return 'الجمارك';
      case _Route.lcs:
        return 'خطابات الاعتماد';
      case _Route.treasury:
        return 'الخزينة';
      case _Route.accounts:
        return 'الحسابات';
      case _Route.expenses:
        return 'المصروفات';
      case _Route.financialReports:
        return 'التقارير المالية';
      case _Route.journalEntries:
        return 'القيود المحاسبية';
      case _Route.support:
        return 'الدعم الفني';
      case _Route.maintenance:
        return 'الصيانة';
      case _Route.realEstate:
        return 'العقارات';
      case _Route.assets:
        return 'الأصول';
      case _Route.legalCases:
        return 'القضايا القانونية';
      case _Route.auditLog:
        return 'سجل التدقيق';
    }
    return '';
  }

  void _go(String r) {
    setState(() => _route = r);
    Navigator.of(context).maybePop();
  }

  void _openMyProfile() {
    final p = widget.profile;
    final id = p.employeeId;
    if (id == null || id.isEmpty) return;
    Navigator.of(context).maybePop();
    Navigator.of(context).push<void>(
      MaterialPageRoute<void>(
        builder: (_) => EmployeeDetailPage(employeeId: id, profile: p),
      ),
    );
  }

  bool _visible(UserProfile p, String permKey, {bool employeeVisible = true}) {
    if (p.isAdmin) return true;
    if (p.isEmployee) return employeeVisible;
    return p.can(permKey);
  }

  // ───────────── Bottom navigation: 4 items ─────────────
  int _bottomIndex() {
    switch (_route) {
      case _Route.settings:
        return 0;
      case _Route.messages:
        return 1;
      case _Route.tasks:
        return 2;
      default:
        return 3;
    }
  }

  void _onBottomTap(int i) {
    switch (i) {
      case 0:
        _go(_Route.settings);
        break;
      case 1:
        _go(_Route.messages);
        break;
      case 2:
        _go(_Route.tasks);
        break;
      case 3:
        _go(_Route.dashboard);
        break;
    }
  }

  @override
  Widget build(BuildContext context) {
    final p = widget.profile;

    return Directionality(
      textDirection: TextDirection.rtl,
      child: Scaffold(
        appBar: _buildAppBar(p),
        drawer: _buildDrawer(p),
        body: SafeArea(child: _body(p)),
        bottomNavigationBar: _buildBottomNav(),
      ),
    );
  }

  // ───────────── App bar (مطابق لـ Figma) ─────────────
  PreferredSizeWidget _buildAppBar(UserProfile p) {
    return AppBar(
      title: Text(_titleOf(_route)),
      centerTitle: true,
      leading: Builder(
        builder: (ctx) => IconButton(
          tooltip: 'بحث',
          icon: const Icon(Icons.search),
          onPressed: () {
            ScaffoldMessenger.of(ctx).showSnackBar(
              const SnackBar(
                  content: Text('قريباً: البحث الشامل في كل المنظومة')),
            );
          },
        ),
      ),
      actions: [
        Builder(
          builder: (ctx) => IconButton(
            tooltip: 'القائمة',
            icon: const Icon(Icons.menu_rounded),
            onPressed: () => Scaffold.of(ctx).openDrawer(),
          ),
        ),
        Stack(
          children: [
            IconButton(
              tooltip: 'الإشعارات',
              icon: const Icon(Icons.notifications_outlined),
              onPressed: () {
                ScaffoldMessenger.of(context).showSnackBar(
                  const SnackBar(content: Text('قريباً: الإشعارات')),
                );
              },
            ),
            const Positioned(
              right: 6,
              top: 6,
              child: _NotifBadge(count: 3),
            ),
          ],
        ),
      ],
    );
  }

  // ───────────── Bottom navigation ─────────────
  Widget _buildBottomNav() {
    return BottomNavigationBar(
      currentIndex: _bottomIndex(),
      onTap: _onBottomTap,
      items: const [
        BottomNavigationBarItem(
          icon: Icon(Icons.settings_outlined),
          label: 'الإعدادات',
        ),
        BottomNavigationBarItem(
          icon: Icon(Icons.chat_bubble_outline),
          label: 'الرسائل',
        ),
        BottomNavigationBarItem(
          icon: Icon(Icons.assignment_outlined),
          label: 'المهام',
        ),
        BottomNavigationBarItem(
          icon: Icon(Icons.home_outlined),
          label: 'الرئيسية',
        ),
      ],
    );
  }

  // ───────────── Drawer (مطابق Figma) ─────────────
  Widget _buildDrawer(UserProfile p) {
    final dark = Theme.of(context).brightness == Brightness.dark;
    final sideBg = AppTheme.sidebarBackground(dark);
    final sideFg = AppTheme.sidebarForeground(dark);
    final sideSel = AppTheme.sidebarSelectedTile(dark);
    final initial = p.displayName.isNotEmpty ? p.displayName.substring(0, 1) : '?';
    final roleLabel = p.isAdmin
        ? 'مدير'
        : p.isHr
            ? 'موارد بشرية'
            : 'موظف';

    return Drawer(
      backgroundColor: sideBg,
      child: Theme(
        data: Theme.of(context).copyWith(
          listTileTheme: ListTileThemeData(
            iconColor: sideFg,
            textColor: sideFg,
            selectedTileColor: sideSel,
            selectedColor: Colors.white,
            dense: true,
            contentPadding: const EdgeInsets.symmetric(horizontal: 16),
          ),
          dividerTheme: DividerThemeData(
            color: sideFg.withValues(alpha: 0.15),
            space: 12,
          ),
        ),
        child: ListView(
          padding: EdgeInsets.zero,
          children: [
            _drawerHeader(p, initial, roleLabel),

            // ───── الرئيسية والموارد البشرية ─────
            _section(sideFg, '─── الموارد البشرية ───'),
            _tile(_Route.dashboard, Icons.home_outlined, 'الرئيسية'),
            if (p.isEmployee && (p.employeeId?.isNotEmpty ?? false))
              ListTile(
                leading: const Icon(Icons.badge_outlined),
                title: const Text('ملفي الشخصي'),
                onTap: _openMyProfile,
              ),
            if (_visible(p, 'manageEmployees', employeeVisible: false))
              _tile(_Route.employees, Icons.groups_2_outlined, 'الموظفون'),
            if (_visible(p, 'manageDepartments', employeeVisible: false))
              _tile(_Route.departments, Icons.account_tree_outlined, 'الأقسام'),
            if (_visible(p, 'manageShifts', employeeVisible: false))
              _tile(_Route.shifts, Icons.schedule_outlined, 'الشفتات'),
            if (_visible(p, 'manageLocations'))
              _tile(_Route.locations, Icons.location_on_outlined, 'أماكن العمل'),
            if (_visible(p, 'manageAttendance'))
              _tile(_Route.attendance, Icons.calendar_month_outlined,
                  'الحضور والانصراف'),
            if (_visible(p, 'manageLeaves'))
              _tile(_Route.leaves, Icons.event_available_outlined, 'الإجازات'),
            if (_visible(p, 'managePolicy', employeeVisible: false))
              _tile(_Route.hrPolicy, Icons.policy_outlined, 'السياسة والعطل'),
            if (_visible(p, 'managePayroll'))
              _tile(_Route.payroll, Icons.payments_outlined, 'الرواتب'),
            if (_visible(p, 'manageTasks'))
              _tile(_Route.tasks, Icons.task_alt_outlined, 'المهام'),

            // ───── قسم المخازن ─────
            if (_visible(p, 'manageWarehouses', employeeVisible: false)) ...[
              _section(sideFg, '─── قسم المخازن ───'),
              _tile(_Route.warehouses, Icons.warehouse_outlined,
                  'إدارة المخازن'),
              _tile(_Route.inventory, Icons.inventory_2_outlined, 'المخزون'),
              _tile(_Route.receipts, Icons.receipt_long_outlined,
                  'أذون استلام'),
              _tile(_Route.issues, Icons.outbox_outlined, 'أذون صرف'),
              _tile(_Route.transfers, Icons.swap_horiz_outlined, 'نقل بضاعة'),
              _tile(_Route.stockCount, Icons.fact_check_outlined, 'الجرد'),
              _tile(_Route.catalog, Icons.category_outlined, 'كتالوج المنتجات'),
              _tile(_Route.serials, Icons.qr_code_2_outlined,
                  'الأرقام التسلسلية'),
            ],

            // ───── المبيعات ─────
            if (_visible(p, 'manageSales', employeeVisible: false)) ...[
              _section(sideFg, '─── المبيعات ───'),
              _tile(_Route.salesInvoices, Icons.point_of_sale_outlined,
                  'فواتير البيع'),
              _tile(_Route.customers, Icons.people_outline, 'العملاء'),
              _tile(_Route.quotes, Icons.description_outlined, 'العروض'),
              _tile(_Route.returns, Icons.assignment_return_outlined,
                  'المرتجعات'),
              _tile(_Route.installments, Icons.calendar_view_month_outlined,
                  'التقسيط'),
              _tile(_Route.cheques, Icons.receipt_outlined, 'الشيكات'),
            ],

            // ───── المشتريات ─────
            if (_visible(p, 'managePurchases', employeeVisible: false)) ...[
              _section(sideFg, '─── المشتريات ───'),
              _tile(_Route.purchaseInvoices, Icons.shopping_cart_outlined,
                  'فواتير الشراء'),
              _tile(_Route.suppliers, Icons.local_shipping_outlined,
                  'الموردون'),
              _tile(_Route.shipments, Icons.flight_outlined, 'الشحنات'),
              _tile(_Route.customs, Icons.airplane_ticket_outlined, 'الجمارك'),
              _tile(_Route.lcs, Icons.payments_outlined, 'خطابات الاعتماد'),
            ],

            // ───── المالية ─────
            if (_visible(p, 'manageFinance', employeeVisible: false)) ...[
              _section(sideFg, '─── المالية ───'),
              _tile(_Route.treasury, Icons.account_balance_wallet_outlined,
                  'الخزينة'),
              _tile(_Route.accounts, Icons.account_tree_outlined, 'الحسابات'),
              _tile(_Route.expenses, Icons.attach_money_outlined, 'المصروفات'),
              _tile(_Route.financialReports, Icons.pie_chart_outline_outlined,
                  'التقارير المالية'),
              _tile(_Route.journalEntries, Icons.book_outlined,
                  'القيود المحاسبية'),
            ],

            // ───── أخرى ─────
            _section(sideFg, '─── أخرى ───'),
            if (_visible(p, 'manageMessages'))
              _tile(_Route.messages, Icons.chat_bubble_outline, 'الرسائل'),
            _tile(_Route.support, Icons.headset_mic_outlined, 'الدعم الفني'),
            if (_visible(p, 'manageWarehouses', employeeVisible: false))
              _tile(_Route.maintenance, Icons.build_outlined, 'الصيانة'),
            if (!p.isEmployee)
              _tile(_Route.realEstate, Icons.apartment_outlined, 'العقارات'),
            if (!p.isEmployee)
              _tile(_Route.assets, Icons.computer_outlined, 'الأصول'),
            if (p.isAdmin || p.isHr)
              _tile(_Route.legalCases, Icons.gavel_outlined, 'القضايا القانونية'),

            // ───── الإدارة ─────
            if (p.isAdmin) ...[
              _section(sideFg, '─── الإدارة ───'),
              _tile(_Route.auditLog, Icons.history_outlined, 'سجل التدقيق'),
            ],
            _tile(_Route.settings, Icons.settings_outlined, 'الإعدادات'),

            const Divider(),
            ListTile(
              leading: const Icon(Icons.logout, color: Colors.redAccent),
              title: const Text('تسجيل الخروج',
                  style: TextStyle(color: Colors.redAccent)),
              onTap: () {
                Navigator.of(context).maybePop();
                context.read<AuthController>().signOut();
              },
            ),
            const SizedBox(height: 16),
          ],
        ),
      ),
    );
  }

  Widget _drawerHeader(UserProfile p, String initial, String roleLabel) {
    return Container(
      decoration: const BoxDecoration(
        gradient: LinearGradient(
          begin: Alignment.topRight,
          end: Alignment.bottomLeft,
          colors: [
            Color(0xFF1A2C4E),
            Color(0xFF0F1E3A),
          ],
        ),
      ),
      padding: const EdgeInsets.fromLTRB(16, 32, 16, 20),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Container(
                width: 56,
                height: 56,
                decoration: BoxDecoration(
                  color: Colors.white.withValues(alpha: 0.15),
                  shape: BoxShape.circle,
                ),
                alignment: Alignment.center,
                child: ClipOval(
                  child: Image.asset(
                    kAppLogoAsset,
                    width: 52,
                    height: 52,
                    fit: BoxFit.cover,
                    errorBuilder: (context, error, stackTrace) => Text(
                      initial,
                      style: const TextStyle(
                        color: Colors.white,
                        fontWeight: FontWeight.bold,
                        fontSize: 24,
                      ),
                    ),
                  ),
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      p.displayName,
                      style: const TextStyle(
                          color: Colors.white,
                          fontSize: 16,
                          fontWeight: FontWeight.bold),
                      overflow: TextOverflow.ellipsis,
                    ),
                    const SizedBox(height: 2),
                    Text(
                      roleLabel,
                      style: const TextStyle(
                          color: Colors.white70, fontSize: 12),
                    ),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 6),
          Text(
            p.email,
            style: const TextStyle(
                color: Colors.white60,
                fontSize: 11,
                fontFamily: 'monospace'),
          ),
        ],
      ),
    );
  }

  Widget _section(Color fg, String text) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 14, 16, 4),
      child: Text(
        text,
        style: TextStyle(
          color: fg.withValues(alpha: 0.55),
          fontSize: 11,
          fontWeight: FontWeight.w700,
          letterSpacing: 0.5,
        ),
      ),
    );
  }

  Widget _tile(String r, IconData icon, String label) {
    return ListTile(
      leading: Icon(icon, size: 20),
      title: Text(label, style: const TextStyle(fontSize: 13)),
      selected: _route == r,
      onTap: () => _go(r),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
    );
  }

  // ───────────── Body router ─────────────
  Widget _body(UserProfile p) {
    switch (_route) {
      case _Route.dashboard:
        return DashboardPage(profile: p);
      case _Route.employees:
        return EmployeesPage(profile: p);
      case _Route.departments:
        return DepartmentsPage(profile: p);
      case _Route.shifts:
        return ShiftsPage(profile: p);
      case _Route.locations:
        return LocationsPage(profile: p);
      case _Route.attendance:
        return AttendancePage(profile: p);
      case _Route.leaves:
        return LeavesPage(profile: p);
      case _Route.hrPolicy:
        return HrPolicyPage(profile: p);
      case _Route.payroll:
        return PayrollPage(profile: p);
      case _Route.tasks:
        return TasksPage(profile: p);
      case _Route.messages:
        return MessagesPage(profile: p);
      case _Route.settings:
        return SettingsPage(profile: p);
      // ERP modules
      case _Route.warehouses:
        return ErpModules.warehouses(p);
      case _Route.inventory:
        return ErpModules.inventory(p);
      case _Route.receipts:
        return ErpModules.receipts(p);
      case _Route.issues:
        return ErpModules.issues(p);
      case _Route.transfers:
        return ErpModules.transfers(p);
      case _Route.stockCount:
        return ErpModules.stockCount(p);
      case _Route.catalog:
        return ErpModules.catalog(p);
      case _Route.serials:
        return ErpModules.serials(p);
      case _Route.salesInvoices:
        return ErpModules.salesInvoices(p);
      case _Route.customers:
        return ErpModules.customers(p);
      case _Route.quotes:
        return ErpModules.quotes(p);
      case _Route.returns:
        return ErpModules.returns(p);
      case _Route.installments:
        return ErpModules.installments(p);
      case _Route.cheques:
        return ErpModules.cheques(p);
      case _Route.purchaseInvoices:
        return ErpModules.purchaseInvoices(p);
      case _Route.suppliers:
        return ErpModules.suppliers(p);
      case _Route.shipments:
        return ErpModules.shipments(p);
      case _Route.customs:
        return ErpModules.customs(p);
      case _Route.lcs:
        return ErpModules.letterOfCredit(p);
      case _Route.treasury:
        return ErpModules.treasury(p);
      case _Route.accounts:
        return ErpModules.accounts(p);
      case _Route.expenses:
        return ErpModules.expenses(p);
      case _Route.financialReports:
        return ErpModules.financialReports(p);
      case _Route.journalEntries:
        return ErpModules.journalEntries(p);
      case _Route.support:
        return ErpModules.support(p);
      case _Route.maintenance:
        return ErpModules.maintenance(p);
      case _Route.realEstate:
        return ErpModules.realEstate(p);
      case _Route.assets:
        return ErpModules.assets(p);
      case _Route.legalCases:
        return ErpModules.legalCases(p);
      case _Route.auditLog:
        return ErpModules.auditLog(p);
    }
    return DashboardPage(profile: p);
  }
}

class _NotifBadge extends StatelessWidget {
  const _NotifBadge({required this.count});
  final int count;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: 18,
      height: 18,
      alignment: Alignment.center,
      decoration: const BoxDecoration(
        color: AppPalette.destructive,
        shape: BoxShape.circle,
      ),
      child: Text(
        '$count',
        style: const TextStyle(
            color: Colors.white,
            fontSize: 10,
            fontWeight: FontWeight.bold,
            height: 1),
      ),
    );
  }
}
