import 'package:flutter/material.dart';
import 'package:hamad_hr_mobile/constants/system_credentials.dart';
import 'package:hamad_hr_mobile/models/app_user.dart';
import 'package:hamad_hr_mobile/services/app_settings_controller.dart';
import 'package:hamad_hr_mobile/services/auth_controller.dart';
import 'package:hamad_hr_mobile/services/employee_account_service.dart';
import 'package:hamad_hr_mobile/theme/app_theme.dart';
import 'package:provider/provider.dart';

class SettingsPage extends StatefulWidget {
  const SettingsPage({super.key, required this.profile});

  final UserProfile profile;

  @override
  State<SettingsPage> createState() => _SettingsPageState();
}

class _SettingsPageState extends State<SettingsPage> {
  final bool _busy = false;

  @override
  Widget build(BuildContext context) {
    final settings = context.watch<AppSettingsController>();
    final p = widget.profile;

    return Stack(
      children: [
        ListView(
          padding: const EdgeInsets.fromLTRB(16, 16, 16, 32),
          children: [
            _SectionCard(
              title: 'المظهر',
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Text(
                    'اختر ثيم التطبيق:',
                    style:
                        TextStyle(color: AppPalette.muted, fontSize: 13),
                  ),
                  const SizedBox(height: 10),
                  Row(
                    children: [
                      Expanded(
                        child: _ThemePill(
                          icon: Icons.light_mode_outlined,
                          label: 'فاتح',
                          selected: settings.themeMode == ThemeMode.light,
                          onTap: () =>
                              settings.setThemeMode(ThemeMode.light),
                        ),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: _ThemePill(
                          icon: Icons.dark_mode_outlined,
                          label: 'داكن',
                          selected: settings.themeMode == ThemeMode.dark,
                          onTap: () => settings.setThemeMode(ThemeMode.dark),
                        ),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: _ThemePill(
                          icon: Icons.tune,
                          label: 'تلقائي',
                          selected: settings.themeMode == ThemeMode.system,
                          onTap: () =>
                              settings.setThemeMode(ThemeMode.system),
                        ),
                      ),
                    ],
                  ),
                ],
              ),
            ),
            const SizedBox(height: 16),

            // إنشاء موظف عادي (HR / Admin)
            if (p.canManageHr && p.can('manageEmployees')) ...[
              const _CreateEmployeeSection(),
              const SizedBox(height: 16),
            ],

            // إنشاء حسابات HR — للمدير فقط
            if (p.isAdmin) ...[
              const _CreateHrSection(),
              const SizedBox(height: 16),
              const _HrAccountsList(),
              const SizedBox(height: 16),
            ],

            const _AppInfoCard(),
            const SizedBox(height: 16),

            Center(
              child: TextButton.icon(
                icon: const Icon(Icons.logout, color: Colors.red),
                onPressed: _busy
                    ? null
                    : () => context.read<AuthController>().signOut(),
                label: const Text(
                  'تسجيل الخروج',
                  style: TextStyle(color: Colors.red),
                ),
              ),
            ),
          ],
        ),
        if (_busy)
          const Positioned.fill(
            child: ColoredBox(
              color: Color(0x33000000),
              child: Center(child: CircularProgressIndicator()),
            ),
          ),
      ],
    );
  }
}

// ──────────────────────────────────────────────────────────
//                       Reusable parts
// ──────────────────────────────────────────────────────────

class _SectionCard extends StatelessWidget {
  const _SectionCard({
    required this.title,
    required this.child,
    this.icon,
    this.tint,
  });

  final String title;
  final Widget child;
  final IconData? icon;
  final Color? tint;

  @override
  Widget build(BuildContext context) {
    return Card(
      clipBehavior: Clip.antiAlias,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Container(
            padding:
                const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
            decoration: BoxDecoration(
              color: tint ?? AppPalette.surface.withValues(alpha: 0.4),
              border: Border(
                bottom: BorderSide(color: AppPalette.border),
              ),
            ),
            child: Row(
              children: [
                if (icon != null) ...[
                  Icon(icon, size: 18, color: AppPalette.primary),
                  const SizedBox(width: 8),
                ],
                Expanded(
                  child: Text(
                    title,
                    style: TextStyle(
                      fontWeight: FontWeight.bold,
                      fontSize: 14,
                      color: AppPalette.onSurface,
                    ),
                  ),
                ),
              ],
            ),
          ),
          Padding(
            padding: const EdgeInsets.all(16),
            child: child,
          ),
        ],
      ),
    );
  }
}

class _ThemePill extends StatelessWidget {
  const _ThemePill({
    required this.icon,
    required this.label,
    required this.selected,
    required this.onTap,
  });

  final IconData icon;
  final String label;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(8),
      child: Container(
        padding: const EdgeInsets.symmetric(vertical: 10, horizontal: 8),
        decoration: BoxDecoration(
          color: selected ? AppPalette.primary : Colors.transparent,
          borderRadius: BorderRadius.circular(8),
          border: Border.all(
            color: selected ? AppPalette.primary : AppPalette.border,
          ),
        ),
        child: Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Icon(icon,
                size: 18,
                color: selected ? Colors.white : AppPalette.muted),
            const SizedBox(width: 6),
            Text(
              label,
              style: TextStyle(
                color: selected ? Colors.white : AppPalette.onSurface,
                fontWeight: FontWeight.w600,
                fontSize: 13,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

// ──────────────────────────────────────────────────────────
//                Create regular Employee
// ──────────────────────────────────────────────────────────

class _CreateEmployeeSection extends StatefulWidget {
  const _CreateEmployeeSection();

  @override
  State<_CreateEmployeeSection> createState() =>
      _CreateEmployeeSectionState();
}

class _CreateEmployeeSectionState extends State<_CreateEmployeeSection> {
  final _email = TextEditingController();
  final _password = TextEditingController();
  final _name = TextEditingController();
  final _dept = TextEditingController();
  final _pos = TextEditingController();
  final _phone = TextEditingController();
  final _salary = TextEditingController();
  bool _showPwd = false;
  bool _busy = false;

  @override
  void dispose() {
    _email.dispose();
    _password.dispose();
    _name.dispose();
    _dept.dispose();
    _pos.dispose();
    _phone.dispose();
    _salary.dispose();
    super.dispose();
  }

  void _generatePassword() {
    final raw = DateTime.now().microsecondsSinceEpoch.toRadixString(36);
    final pwd = 'P${raw.substring(raw.length - 7)}!';
    setState(() => _password.text = pwd);
  }

  Future<void> _submit() async {
    final email = _email.text.trim();
    if (!email.contains('@') || _password.text.length < 6) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
            content:
                Text('أدخل بريداً صحيحاً وكلمة مرور 6 أحرف على الأقل.')),
      );
      return;
    }
    if (_name.text.trim().isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('أدخل اسم الموظف.')),
      );
      return;
    }
    setState(() => _busy = true);
    final svc = context.read<EmployeeAccountService>();
    final err = await svc.createEmployeeWithAuth(
      email: email,
      password: _password.text,
      displayName: _name.text.trim(),
      department: _dept.text.trim(),
      position: _pos.text.trim(),
      phone: _phone.text.trim(),
      salary: _salary.text.trim(),
    );
    if (!mounted) return;
    setState(() => _busy = false);
    if (err != null) {
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text(err)));
    } else {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('تم إنشاء حساب الموظف بنجاح.')),
      );
      _email.clear();
      _password.clear();
      _name.clear();
      _dept.clear();
      _pos.clear();
      _phone.clear();
      _salary.clear();
    }
  }

  @override
  Widget build(BuildContext context) {
    return _SectionCard(
      title: 'إنشاء حساب موظف',
      icon: Icons.person_add_alt_1_outlined,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          _miniLabel('البريد الإلكتروني *'),
          TextField(
            controller: _email,
            keyboardType: TextInputType.emailAddress,
            textDirection: TextDirection.ltr,
            decoration: const InputDecoration(
              hintText: 'name@$kInternalEmailDomain',
            ),
          ),
          const SizedBox(height: 10),
          _miniLabel('كلمة المرور *'),
          Row(
            children: [
              Expanded(
                child: TextField(
                  controller: _password,
                  obscureText: !_showPwd,
                  textDirection: TextDirection.ltr,
                  decoration: InputDecoration(
                    hintText: '••••••••',
                    suffixIcon: IconButton(
                      onPressed: () =>
                          setState(() => _showPwd = !_showPwd),
                      icon: Icon(_showPwd
                          ? Icons.visibility_off_outlined
                          : Icons.visibility_outlined),
                    ),
                  ),
                ),
              ),
              const SizedBox(width: 8),
              IconButton.outlined(
                onPressed: _generatePassword,
                tooltip: 'توليد تلقائي',
                icon: Icon(Icons.refresh, color: AppPalette.primary),
              ),
            ],
          ),
          const SizedBox(height: 10),
          _miniLabel('الاسم الكامل *'),
          TextField(
            controller: _name,
            decoration: const InputDecoration(hintText: 'الاسم الرباعي'),
          ),
          const SizedBox(height: 10),
          Row(
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    _miniLabel('القسم'),
                    TextField(
                      controller: _dept,
                      decoration:
                          const InputDecoration(hintText: 'مثال: المبيعات'),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    _miniLabel('الوظيفة'),
                    TextField(
                      controller: _pos,
                      decoration: const InputDecoration(
                          hintText: 'المسمى الوظيفي'),
                    ),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
          Row(
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    _miniLabel('الهاتف'),
                    TextField(
                      controller: _phone,
                      keyboardType: TextInputType.phone,
                      textDirection: TextDirection.ltr,
                      decoration:
                          const InputDecoration(hintText: '01xxxxxxxxx'),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    _miniLabel('الراتب'),
                    TextField(
                      controller: _salary,
                      keyboardType: TextInputType.number,
                      textDirection: TextDirection.ltr,
                      decoration: const InputDecoration(hintText: '0'),
                    ),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 14),
          SizedBox(
            height: 48,
            child: FilledButton.icon(
              onPressed: _busy ? null : _submit,
              icon: _busy
                  ? const SizedBox(
                      width: 18,
                      height: 18,
                      child: CircularProgressIndicator(
                          strokeWidth: 2, color: Colors.white))
                  : const Icon(Icons.check, size: 18),
              label: Text(_busy ? 'جاري الإنشاء…' : 'إنشاء الحساب'),
            ),
          ),
        ],
      ),
    );
  }

  Widget _miniLabel(String text) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 4, top: 4),
      child: Text(
        text,
        style: TextStyle(
          fontSize: 11,
          color: AppPalette.muted,
          fontWeight: FontWeight.w600,
        ),
      ),
    );
  }
}

// ──────────────────────────────────────────────────────────
//          Create HR Account (Admin only) + Permissions
// ──────────────────────────────────────────────────────────

class _CreateHrSection extends StatefulWidget {
  const _CreateHrSection();

  @override
  State<_CreateHrSection> createState() => _CreateHrSectionState();
}

class _CreateHrSectionState extends State<_CreateHrSection> {
  final _email = TextEditingController();
  final _password = TextEditingController();
  final _name = TextEditingController();
  late final Map<String, bool> _perms;
  bool _showPwd = false;
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    _perms = defaultHrPermissions();
  }

  @override
  void dispose() {
    _email.dispose();
    _password.dispose();
    _name.dispose();
    super.dispose();
  }

  void _generatePassword() {
    final raw = DateTime.now().microsecondsSinceEpoch.toRadixString(36);
    final pwd = 'Hr${raw.substring(raw.length - 7)}!';
    setState(() => _password.text = pwd);
  }

  Future<void> _submit() async {
    final email = _email.text.trim();
    if (!email.contains('@') || _password.text.length < 6) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
            content:
                Text('أدخل بريداً صحيحاً وكلمة مرور 6 أحرف على الأقل.')),
      );
      return;
    }
    if (_name.text.trim().isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('أدخل اسم حساب HR.')),
      );
      return;
    }
    setState(() => _busy = true);
    final svc = context.read<EmployeeAccountService>();
    final err = await svc.createHrAccount(
      email: email,
      password: _password.text,
      displayName: _name.text.trim(),
      permissions: Map<String, bool>.from(_perms),
    );
    if (!mounted) return;
    setState(() => _busy = false);
    if (err != null) {
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text(err)));
    } else {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('تم إنشاء حساب HR بنجاح.')),
      );
      _email.clear();
      _password.clear();
      _name.clear();
      setState(() => _perms.addAll(defaultHrPermissions()));
    }
  }

  @override
  Widget build(BuildContext context) {
    return _SectionCard(
      title: 'إنشاء حساب موارد بشرية (HR)',
      icon: Icons.shield_outlined,
      tint: AppPalette.primary.withValues(alpha: 0.06),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Container(
            padding: const EdgeInsets.all(10),
            margin: const EdgeInsets.only(bottom: 12),
            decoration: BoxDecoration(
              color: AppPalette.warningBg,
              borderRadius: BorderRadius.circular(8),
              border:
                  Border.all(color: AppPalette.warning.withValues(alpha: 0.3)),
            ),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Icon(Icons.info_outline,
                    size: 16, color: AppPalette.warning),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    'حدّد الصلاحيات التي ستُمنح لهذا الحساب. يمكنك تعديلها لاحقاً من قائمة حسابات HR بالأسفل.',
                    style: TextStyle(
                      fontSize: 11,
                      color: AppPalette.warning,
                      height: 1.4,
                    ),
                  ),
                ),
              ],
            ),
          ),
          _miniLabel('البريد الإلكتروني *'),
          TextField(
            controller: _email,
            keyboardType: TextInputType.emailAddress,
            textDirection: TextDirection.ltr,
            decoration: const InputDecoration(
              hintText: 'hr@$kInternalEmailDomain',
            ),
          ),
          const SizedBox(height: 10),
          _miniLabel('كلمة المرور *'),
          Row(
            children: [
              Expanded(
                child: TextField(
                  controller: _password,
                  obscureText: !_showPwd,
                  textDirection: TextDirection.ltr,
                  decoration: InputDecoration(
                    hintText: '••••••••',
                    suffixIcon: IconButton(
                      onPressed: () =>
                          setState(() => _showPwd = !_showPwd),
                      icon: Icon(_showPwd
                          ? Icons.visibility_off_outlined
                          : Icons.visibility_outlined),
                    ),
                  ),
                ),
              ),
              const SizedBox(width: 8),
              IconButton.outlined(
                onPressed: _generatePassword,
                tooltip: 'توليد تلقائي',
                icon: Icon(Icons.refresh, color: AppPalette.primary),
              ),
            ],
          ),
          const SizedBox(height: 10),
          _miniLabel('الاسم الكامل *'),
          TextField(
            controller: _name,
            decoration: const InputDecoration(hintText: 'مثال: مدير HR'),
          ),
          const SizedBox(height: 16),
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
            child: Text(
              'الصلاحيات:',
              style: TextStyle(
                fontWeight: FontWeight.bold,
                color: AppPalette.onSurface,
                fontSize: 13,
              ),
            ),
          ),
          ...kHrPermissionKeys.map((k) {
            final label = kHrPermissionLabels[k] ?? k;
            return SwitchListTile(
              dense: true,
              contentPadding:
                  const EdgeInsets.symmetric(horizontal: 4),
              title: Text(label, style: const TextStyle(fontSize: 13)),
              value: _perms[k] ?? true,
              activeThumbColor: AppPalette.primary,
              onChanged: (v) => setState(() => _perms[k] = v),
            );
          }),
          const SizedBox(height: 12),
          SizedBox(
            height: 48,
            child: FilledButton.icon(
              onPressed: _busy ? null : _submit,
              icon: _busy
                  ? const SizedBox(
                      width: 18,
                      height: 18,
                      child: CircularProgressIndicator(
                          strokeWidth: 2, color: Colors.white))
                  : const Icon(Icons.add_moderator_outlined, size: 18),
              label: Text(_busy ? 'جاري الإنشاء…' : 'إنشاء حساب HR'),
            ),
          ),
        ],
      ),
    );
  }

  Widget _miniLabel(String text) => Padding(
        padding: const EdgeInsets.only(bottom: 4, top: 4),
        child: Text(
          text,
          style: TextStyle(
            fontSize: 11,
            color: AppPalette.muted,
            fontWeight: FontWeight.w600,
          ),
        ),
      );
}

// ──────────────────────────────────────────────────────────
//                   Existing HR Accounts list
// ──────────────────────────────────────────────────────────

class _HrAccountsList extends StatelessWidget {
  const _HrAccountsList();

  @override
  Widget build(BuildContext context) {
    return _SectionCard(
      title: 'حسابات HR الحالية',
      icon: Icons.groups_2_outlined,
      child: StreamBuilder<List<UserProfile>>(
        stream: EmployeeAccountService.hrAccountsStream(),
        builder: (context, snap) {
          if (snap.hasError) {
            return Padding(
              padding: const EdgeInsets.all(12),
              child: Text('خطأ: ${snap.error}',
                  style: TextStyle(color: AppPalette.destructive)),
            );
          }
          if (!snap.hasData) {
            return const Padding(
              padding: EdgeInsets.all(20),
              child: Center(child: CircularProgressIndicator()),
            );
          }
          final list = snap.data!;
          if (list.isEmpty) {
            return Padding(
              padding: const EdgeInsets.all(16),
              child: Center(
                child: Text(
                  'لا توجد حسابات HR مُنشأة بعد.',
                  style: TextStyle(color: AppPalette.muted),
                ),
              ),
            );
          }
          return Column(
            children: list
                .map((u) => Padding(
                      padding: const EdgeInsets.only(bottom: 8),
                      child: _HrAccountTile(profile: u),
                    ))
                .toList(),
          );
        },
      ),
    );
  }
}

class _HrAccountTile extends StatelessWidget {
  const _HrAccountTile({required this.profile});

  final UserProfile profile;

  Future<void> _editPermissions(BuildContext context) async {
    final perms =
        Map<String, bool>.from(profile.permissions.isEmpty
            ? defaultHrPermissions()
            : profile.permissions);
    await showDialog<void>(
      context: context,
      builder: (ctx) {
        return StatefulBuilder(
          builder: (ctx, setLocal) {
            return AlertDialog(
              title: Text('صلاحيات: ${profile.displayName}'),
              content: SizedBox(
                width: double.maxFinite,
                child: ListView(
                  shrinkWrap: true,
                  children: kHrPermissionKeys.map((k) {
                    return SwitchListTile(
                      dense: true,
                      title: Text(kHrPermissionLabels[k] ?? k,
                          style: const TextStyle(fontSize: 13)),
                      value: perms[k] ?? true,
                      activeThumbColor: AppPalette.primary,
                      onChanged: (v) => setLocal(() => perms[k] = v),
                    );
                  }).toList(),
                ),
              ),
              actions: [
                TextButton(
                  onPressed: () => Navigator.pop(ctx),
                  child: const Text('إلغاء'),
                ),
                FilledButton(
                  onPressed: () async {
                    final svc = ctx.read<EmployeeAccountService>();
                    final err = await svc.updateHrPermissions(
                      uid: profile.uid,
                      permissions: perms,
                    );
                    if (!ctx.mounted) return;
                    Navigator.pop(ctx);
                    if (err != null) {
                      ScaffoldMessenger.of(ctx).showSnackBar(
                          SnackBar(content: Text(err)));
                    } else {
                      ScaffoldMessenger.of(ctx).showSnackBar(
                        const SnackBar(content: Text('تم حفظ الصلاحيات.')),
                      );
                    }
                  },
                  child: const Text('حفظ'),
                ),
              ],
            );
          },
        );
      },
    );
  }

  Future<void> _confirmDelete(BuildContext context) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('تأكيد إلغاء الحساب'),
        content: Text(
          '${profile.displayName} ({${profile.email}})\n'
          'سيتم إلغاء الوصول لهذا الحساب من النظام (لن يتم حذف Auth، أعد تفعيله من Console عند الحاجة).',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('إلغاء'),
          ),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: Colors.red),
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('إلغاء الحساب'),
          ),
        ],
      ),
    );
    if (ok != true || !context.mounted) return;
    final svc = context.read<EmployeeAccountService>();
    final err = await svc.revokeHrAccount(profile.uid);
    if (!context.mounted) return;
    if (err != null) {
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text(err)));
    } else {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('تم إلغاء الحساب.')),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final granted = profile.permissions.values.where((v) => v).length;
    final total = kHrPermissionKeys.length;
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: AppPalette.surface,
        borderRadius: BorderRadius.circular(10),
        border: Border.all(color: AppPalette.border),
      ),
      child: Row(
        children: [
          CircleAvatar(
            radius: 20,
            backgroundColor: AppPalette.primary,
            child: Text(
              profile.displayName.isNotEmpty
                  ? profile.displayName.characters.first
                  : '?',
              style: const TextStyle(
                  color: Colors.white, fontWeight: FontWeight.bold),
            ),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  profile.displayName,
                  style: const TextStyle(
                      fontWeight: FontWeight.bold, fontSize: 14),
                ),
                Text(
                  profile.email,
                  style: TextStyle(
                      color: AppPalette.muted,
                      fontSize: 12,
                      fontFamily: 'monospace'),
                ),
                const SizedBox(height: 4),
                Container(
                  padding: const EdgeInsets.symmetric(
                      horizontal: 8, vertical: 2),
                  decoration: BoxDecoration(
                    color: AppPalette.primary.withValues(alpha: 0.1),
                    borderRadius: BorderRadius.circular(20),
                  ),
                  child: Text(
                    'الصلاحيات: $granted / $total',
                    style: TextStyle(
                      color: AppPalette.primary,
                      fontSize: 11,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                ),
              ],
            ),
          ),
          IconButton(
            tooltip: 'تعديل الصلاحيات',
            onPressed: () => _editPermissions(context),
            icon: Icon(Icons.tune, color: AppPalette.primary),
          ),
          IconButton(
            tooltip: 'إلغاء الحساب',
            onPressed: () => _confirmDelete(context),
            icon: const Icon(Icons.person_off_outlined, color: Colors.red),
          ),
        ],
      ),
    );
  }
}

// ──────────────────────────────────────────────────────────
//                       App info
// ──────────────────────────────────────────────────────────

class _AppInfoCard extends StatelessWidget {
  const _AppInfoCard();

  @override
  Widget build(BuildContext context) {
    return _SectionCard(
      title: 'معلومات التطبيق',
      icon: Icons.info_outline,
      child: Column(
        children: [
          _row('الإصدار', '$kAppProductName · 2.0.0+1'),
          _row('Firebase Project', kFirebaseProjectId),
          _row('حساب المدير', kOwnerAdminEmail),
        ],
      ),
    );
  }

  Widget _row(String k, String v) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 6),
      child: Row(
        children: [
          Expanded(
            child: Text(k,
                style: TextStyle(color: AppPalette.muted, fontSize: 12)),
          ),
          Text(
            v,
            style: const TextStyle(
                fontFamily: 'monospace',
                fontSize: 12,
                fontWeight: FontWeight.w600),
          ),
        ],
      ),
    );
  }
}
