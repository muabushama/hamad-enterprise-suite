import 'package:flutter/material.dart';
import 'package:hamad_hr_mobile/models/app_user.dart';
import 'package:hamad_hr_mobile/models/employee.dart';
import 'package:hamad_hr_mobile/services/employee_account_service.dart';
import 'package:hamad_hr_mobile/services/hr_repository.dart';
import 'package:hamad_hr_mobile/theme/app_theme.dart';
import 'package:hamad_hr_mobile/ui/hr/employee_detail_page.dart';
import 'package:provider/provider.dart';

class EmployeesPage extends StatelessWidget {
  const EmployeesPage({super.key, required this.profile});

  final UserProfile profile;

  @override
  Widget build(BuildContext context) {
    final repo = context.watch<HrRepository>();
    final canEdit = profile.canManageHr;

    return Stack(
      fit: StackFit.expand,
      children: [
        StreamBuilder<List<Employee>>(
          stream: repo.employeesStream(),
          builder: (context, snap) {
            if (snap.hasError) {
              return Center(child: Text('خطأ: ${snap.error}'));
            }
            if (!snap.hasData) {
              return const Center(child: CircularProgressIndicator());
            }
            final list = snap.data!;
            if (list.isEmpty) {
              return _emptyState();
            }
            return ListView.builder(
              padding: const EdgeInsets.fromLTRB(16, 16, 16, 96),
              itemCount: list.length,
              itemBuilder: (context, i) {
                final e = list[i];
                final code =
                    'EMP-${(i + 1).toString().padLeft(3, '0')}';
                final color = AppPalette
                    .avatarPalette[i % AppPalette.avatarPalette.length];
                return Padding(
                  padding: const EdgeInsets.only(bottom: 8),
                  child: _EmployeeCard(
                    employee: e,
                    code: code,
                    avatarColor: color,
                    profile: profile,
                    canEdit: canEdit,
                    onEdit: canEdit ? () => _addDialog(context, existing: e) : null,
                    onDelete: canEdit
                        ? () => _confirmDelete(context, e)
                        : null,
                  ),
                );
              },
            );
          },
        ),
        if (canEdit)
          Positioned(
            bottom: 16,
            left: 16,
            child: FloatingActionButton(
              onPressed: () => _addDialog(context),
              backgroundColor: AppPalette.primary,
              child: const Icon(Icons.add, color: Colors.white),
            ),
          ),
      ],
    );
  }

  Widget _emptyState() {
    return Center(
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(Icons.groups_2_outlined,
              size: 64, color: AppPalette.muted.withValues(alpha: 0.4)),
          const SizedBox(height: 12),
          const Text('لا يوجد موظفون بعد',
              style: TextStyle(color: AppPalette.muted, fontSize: 14)),
          const SizedBox(height: 4),
          const Text('اضغط زر + لإضافة موظف جديد',
              style: TextStyle(color: AppPalette.muted, fontSize: 12)),
        ],
      ),
    );
  }

  Future<void> _addDialog(BuildContext context, {Employee? existing}) async {
    final isEdit = existing != null;
    final name = TextEditingController(text: existing?.name ?? '');
    final dept = TextEditingController(text: existing?.department ?? '');
    final pos = TextEditingController(text: existing?.position ?? '');
    final phone = TextEditingController(text: existing?.phone ?? '');
    final salary = TextEditingController(text: existing?.salary ?? '');
    final email = TextEditingController(text: existing?.loginEmail ?? '');
    final password = TextEditingController(text: _generatePassword());
    final spouseName = TextEditingController(text: existing?.spouseName ?? '');
    final childrenCount =
        TextEditingController(text: '${existing?.childrenCount ?? 0}');
    final emergencyName =
        TextEditingController(text: existing?.emergencyContactName ?? '');
    final emergencyPhone =
        TextEditingController(text: existing?.emergencyContactPhone ?? '');
    final familyNotes = TextEditingController();
    String? shiftId = existing?.shiftId;
    String? shiftName = existing?.shiftName;
    String maritalStatus = existing?.maritalStatus ?? 'single';

    final saved = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        contentPadding: const EdgeInsets.all(0),
        title: Padding(
          padding: EdgeInsets.fromLTRB(20, 16, 20, 0),
          child: Text(isEdit ? 'تعديل بيانات موظف' : 'موظف جديد'),
        ),
        content: SizedBox(
          width: 460,
          child: SingleChildScrollView(
            padding: const EdgeInsets.fromLTRB(20, 8, 20, 8),
            child: StatefulBuilder(
              builder: (ctx, setSt) => Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  // ─── البيانات الشخصية ───
                  const _SectionTitle('البيانات الشخصية'),
                  _LabeledField(
                    label: 'الاسم الكامل *',
                    child: TextField(
                      controller: name,
                      decoration: const InputDecoration(
                          hintText: 'ادخل الاسم الكامل'),
                    ),
                  ),
                  _LabeledField(
                    label: 'القسم',
                    child: StreamBuilder<List<Map<String, dynamic>>>(
                      stream: context
                          .read<HrRepository>()
                          .departmentsStream(),
                      builder: (context, depSnap) {
                        final deps = depSnap.data ?? const [];
                        return DropdownButtonFormField<String>(
                          initialValue:
                              dept.text.isEmpty ? null : dept.text,
                          items: [
                            for (final d in deps)
                              DropdownMenuItem(
                                value: '${d['name']}',
                                child: Text('${d['name']}'),
                              ),
                          ],
                          onChanged: (v) {
                            dept.text = v ?? '';
                          },
                          decoration: const InputDecoration(
                              hintText: 'اختر القسم'),
                        );
                      },
                    ),
                  ),
                  _LabeledField(
                    label: 'الوظيفة/المسمى الوظيفي',
                    child: TextField(
                      controller: pos,
                      decoration:
                          const InputDecoration(hintText: 'مثال: محاسب'),
                    ),
                  ),
                  _LabeledField(
                    label: 'رقم الهاتف',
                    child: TextField(
                      controller: phone,
                      keyboardType: TextInputType.phone,
                      decoration:
                          const InputDecoration(hintText: '05xxxxxxxx'),
                    ),
                  ),
                  _LabeledField(
                    label: 'الراتب',
                    child: TextField(
                      controller: salary,
                      keyboardType: TextInputType.number,
                      decoration: const InputDecoration(hintText: '0'),
                    ),
                  ),
                  _LabeledField(
                    label: 'الشفت / موعد العمل',
                    child: StreamBuilder<List<Map<String, dynamic>>>(
                      stream: context.read<HrRepository>().shiftsStream(),
                      builder: (context, shiftSnap) {
                        final shifts = shiftSnap.data ?? const [];
                        return DropdownButtonFormField<String>(
                          initialValue: shiftId,
                          items: [
                            for (final s in shifts)
                              DropdownMenuItem(
                                value: '${s['id']}',
                                child: Text(
                                  '${s['name'] ?? ''} (${s['startTime'] ?? ''} - ${s['endTime'] ?? ''})',
                                ),
                              ),
                          ],
                          onChanged: (v) {
                            setSt(() {
                              shiftId = v;
                              final match = shifts.where((s) => s['id'] == v);
                              shiftName = match.isEmpty
                                  ? null
                                  : '${match.first['name'] ?? ''}';
                            });
                          },
                          decoration:
                              const InputDecoration(hintText: 'اختر الشفت'),
                        );
                      },
                    ),
                  ),

                  const SizedBox(height: 8),
                  const _SectionTitle('بيانات الأسرة'),
                  _LabeledField(
                    label: 'الحالة الاجتماعية',
                    child: DropdownButtonFormField<String>(
                      initialValue: maritalStatus,
                      items: const [
                        DropdownMenuItem(value: 'single', child: Text('أعزب')),
                        DropdownMenuItem(value: 'married', child: Text('متزوج')),
                        DropdownMenuItem(value: 'divorced', child: Text('مطلق')),
                        DropdownMenuItem(value: 'widowed', child: Text('أرمل')),
                      ],
                      onChanged: (v) =>
                          setSt(() => maritalStatus = v ?? 'single'),
                    ),
                  ),
                  _LabeledField(
                    label: 'اسم الزوج/الزوجة',
                    child: TextField(
                      controller: spouseName,
                      decoration:
                          const InputDecoration(hintText: 'اختياري'),
                    ),
                  ),
                  _LabeledField(
                    label: 'عدد الأبناء',
                    child: TextField(
                      controller: childrenCount,
                      keyboardType: TextInputType.number,
                      decoration: const InputDecoration(hintText: '0'),
                    ),
                  ),
                  _LabeledField(
                    label: 'شخص للطوارئ',
                    child: TextField(
                      controller: emergencyName,
                      decoration:
                          const InputDecoration(hintText: 'اسم شخص قريب'),
                    ),
                  ),
                  _LabeledField(
                    label: 'هاتف الطوارئ',
                    child: TextField(
                      controller: emergencyPhone,
                      keyboardType: TextInputType.phone,
                      decoration:
                          const InputDecoration(hintText: '05xxxxxxxx'),
                    ),
                  ),
                  _LabeledField(
                    label: 'ملاحظات الأسرة',
                    child: TextField(
                      controller: familyNotes,
                      maxLines: 2,
                      decoration: const InputDecoration(
                          hintText: 'أي بيانات عائلية إضافية'),
                    ),
                  ),

                  const SizedBox(height: 8),
                  // ─── بيانات الدخول ───
                  const _SectionTitle('بيانات الدخول'),
                  _LabeledField(
                    label: 'البريد الإلكتروني',
                    child: TextField(
                      controller: email,
                      keyboardType: TextInputType.emailAddress,
                      decoration: const InputDecoration(
                          hintText: 'example@company.com'),
                    ),
                  ),
                  _LabeledField(
                    label: 'كلمة المرور',
                    child: Row(
                      children: [
                        OutlinedButton(
                          onPressed: () {
                            setSt(() {
                              password.text = _generatePassword();
                            });
                          },
                          child: const Text('توليد'),
                        ),
                        const SizedBox(width: 8),
                        Expanded(
                          child: TextField(
                            controller: password,
                            obscureText: false,
                            decoration: const InputDecoration(
                                hintText: '********'),
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
        actionsPadding: const EdgeInsets.fromLTRB(20, 0, 20, 16),
        actions: [
          SizedBox(
            width: double.infinity,
            child: FilledButton(
              onPressed: () => Navigator.pop(ctx, true),
              child: Text(isEdit ? 'حفظ التعديلات' : 'حفظ'),
            ),
          ),
        ],
      ),
    );

    if (saved != true) return;
    if (name.text.trim().isEmpty) return;
    if (!context.mounted) return;

    final repo = context.read<HrRepository>();
    final employeeExtraData = <String, dynamic>{
      if (shiftId != null) 'shiftId': shiftId,
      if (shiftName != null) 'shiftName': shiftName,
      'maritalStatus': maritalStatus,
      'spouseName': spouseName.text.trim(),
      'childrenCount': int.tryParse(childrenCount.text.trim()) ?? 0,
      'emergencyContactName': emergencyName.text.trim(),
      'emergencyContactPhone': emergencyPhone.text.trim(),
      'familyMembers': [
        if (spouseName.text.trim().isNotEmpty)
          {
            'relation': 'زوج/زوجة',
            'name': spouseName.text.trim(),
          },
        if ((int.tryParse(childrenCount.text.trim()) ?? 0) > 0)
          {
            'relation': 'أبناء',
            'name': '${int.tryParse(childrenCount.text.trim()) ?? 0} أبناء',
          },
      ],
      'familyNotes': familyNotes.text.trim(),
    };
    try {
      if (!isEdit && email.text.trim().isNotEmpty && password.text.length >= 6) {
        // إنشاء حساب Auth + سجل employee + سجل users، كل ذلك مع تطبيق ثانوي.
        final svc = EmployeeAccountService();
        final err = await svc.createEmployeeWithAuth(
          email: email.text.trim(),
          password: password.text,
          displayName: name.text.trim(),
          department: dept.text.trim(),
          position: pos.text.trim(),
          phone: phone.text.trim(),
          salary: salary.text.trim(),
          shiftId: shiftId,
          shiftName: shiftName,
          extraEmployeeData: employeeExtraData,
        );
        if (err != null) {
          if (context.mounted) {
            ScaffoldMessenger.of(context).showSnackBar(
              SnackBar(content: Text(err)),
            );
          }
          return;
        }
      } else if (!isEdit) {
        await repo.addEmployee(
          Employee(
            id: '',
            name: name.text.trim(),
            department: dept.text.trim(),
            position: pos.text.trim(),
            phone: phone.text.trim(),
            salary: salary.text.trim(),
            shiftId: shiftId,
            shiftName: shiftName,
            maritalStatus: maritalStatus,
            spouseName: spouseName.text.trim(),
            childrenCount: int.tryParse(childrenCount.text.trim()) ?? 0,
            emergencyContactName: emergencyName.text.trim(),
            emergencyContactPhone: emergencyPhone.text.trim(),
            familyMembers:
                List<Map<String, dynamic>>.from(employeeExtraData['familyMembers'] as List),
          ),
        );
      } else {
        await repo.updateEmployee(existing.id, {
          'name': name.text.trim(),
          'department': dept.text.trim(),
          'position': pos.text.trim(),
          'phone': phone.text.trim(),
          'salary': salary.text.trim(),
          'loginEmail': email.text.trim(),
          if (password.text.trim().isNotEmpty) 'loginPassword': password.text.trim(),
          if (shiftId != null) 'shiftId': shiftId,
          if (shiftName != null) 'shiftName': shiftName,
          'maritalStatus': maritalStatus,
          'spouseName': spouseName.text.trim(),
          'childrenCount': int.tryParse(childrenCount.text.trim()) ?? 0,
          'emergencyContactName': emergencyName.text.trim(),
          'emergencyContactPhone': emergencyPhone.text.trim(),
          'familyMembers': List<Map<String, dynamic>>.from(
              employeeExtraData['familyMembers'] as List),
          'familyNotes': familyNotes.text.trim(),
        });
        final loginEmail = email.text.trim();
        final loginPassword = password.text.trim();
        if (loginEmail.isNotEmpty && loginPassword.length >= 6) {
          final svc = EmployeeAccountService();
          final provisionErr = await svc.provisionLoginForExistingEmployee(
            employeeId: existing.id,
            email: loginEmail,
            password: loginPassword,
            displayName: name.text.trim(),
          );
          if (provisionErr != null && context.mounted) {
            ScaffoldMessenger.of(context).showSnackBar(
              SnackBar(content: Text(provisionErr)),
            );
          }
        }
      }
      if (context.mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(isEdit ? 'تم تحديث الموظف' : 'تم حفظ الموظف')),
        );
      }
    } catch (e) {
      if (context.mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('فشل الحفظ: $e')),
        );
      }
    }
  }

  String _generatePassword() {
    const chars =
        'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
    final r = DateTime.now().millisecondsSinceEpoch;
    return List.generate(
            10, (i) => chars[(r >> (i * 2)) % chars.length])
        .join();
  }

  Future<void> _confirmDelete(BuildContext context, Employee e) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('تأكيد حذف الموظف'),
        content: Text('هل تريد حذف "${e.name}"؟'),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('إلغاء'),
          ),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: AppPalette.destructive),
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('حذف'),
          ),
        ],
      ),
    );
    if (ok != true || !context.mounted) return;
    await context.read<HrRepository>().deleteEmployee(e.id);
    if (context.mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('تم حذف الموظف')),
      );
    }
  }
}

class _EmployeeCard extends StatelessWidget {
  const _EmployeeCard({
    required this.employee,
    required this.code,
    required this.avatarColor,
    required this.profile,
    required this.canEdit,
    this.onEdit,
    this.onDelete,
  });

  final Employee employee;
  final String code;
  final Color avatarColor;
  final UserProfile profile;
  final bool canEdit;
  final VoidCallback? onEdit;
  final VoidCallback? onDelete;

  @override
  Widget build(BuildContext context) {
    final initial = employee.name.isNotEmpty ? employee.name[0] : '؟';
    return InkWell(
      onTap: () {
        Navigator.of(context).push<void>(
          MaterialPageRoute<void>(
            builder: (_) => EmployeeDetailPage(
              employeeId: employee.id,
              profile: profile,
            ),
          ),
        );
      },
      borderRadius: BorderRadius.circular(12),
      child: Container(
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: AppPalette.border),
        ),
        padding: const EdgeInsets.all(12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                const Icon(Icons.chevron_left,
                    color: AppPalette.muted, size: 22),
                const SizedBox(width: 4),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.end,
                    children: [
                      Text(
                        employee.name,
                        style: const TextStyle(
                            fontSize: 15,
                            fontWeight: FontWeight.bold,
                            color: AppPalette.onSurface),
                      ),
                      const SizedBox(height: 2),
                      Text(
                        employee.position,
                        style: const TextStyle(
                            color: AppPalette.muted, fontSize: 12),
                      ),
                      const SizedBox(height: 6),
                      Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          if (employee.status != 'active')
                            Container(
                              margin: const EdgeInsetsDirectional.only(start: 6),
                              padding: const EdgeInsets.symmetric(
                                  horizontal: 8, vertical: 2),
                              decoration: BoxDecoration(
                                color: AppPalette.mutedSoft,
                                borderRadius: BorderRadius.circular(20),
                              ),
                              child: const Text('غير نشط',
                                  style: TextStyle(
                                      fontSize: 10, color: AppPalette.muted)),
                            ),
                          Container(
                            padding: const EdgeInsets.symmetric(
                                horizontal: 8, vertical: 2),
                            decoration: BoxDecoration(
                              color: AppPalette.secondary,
                              borderRadius: BorderRadius.circular(20),
                            ),
                            child: Text(
                              employee.department.isEmpty
                                  ? '—'
                                  : employee.department,
                              style: const TextStyle(
                                  fontSize: 10,
                                  color: Colors.white,
                                  fontWeight: FontWeight.w600),
                            ),
                          ),
                          const SizedBox(width: 6),
                          Text(code,
                              style: const TextStyle(
                                  fontSize: 10,
                                  fontFamily: 'monospace',
                                  color: AppPalette.muted)),
                        ],
                      ),
                    ],
                  ),
                ),
                const SizedBox(width: 12),
                CircleAvatar(
                  radius: 22,
                  backgroundColor: avatarColor,
                  child: Text(
                    initial,
                    style: const TextStyle(
                        color: Colors.white,
                        fontWeight: FontWeight.bold,
                        fontSize: 17),
                  ),
                ),
              ],
            ),
        if (canEdit) ...[
          const SizedBox(height: 8),
          const Divider(height: 1),
          Row(
            children: [
              TextButton.icon(
                onPressed: onDelete,
                icon: const Icon(Icons.delete_outline,
                    size: 16, color: AppPalette.destructive),
                label: const Text('حذف',
                    style: TextStyle(
                        fontSize: 12, color: AppPalette.destructive)),
              ),
              TextButton.icon(
                onPressed: onEdit,
                icon: const Icon(Icons.edit_outlined, size: 16),
                label: const Text('تعديل',
                    style: TextStyle(fontSize: 12)),
              ),
            ],
          ),
        ],
          ],
        ),
      ),
    );
  }
}

class _SectionTitle extends StatelessWidget {
  const _SectionTitle(this.text);
  final String text;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(top: 8, bottom: 4),
      child: Text(
        text,
        style: const TextStyle(
          fontSize: 14,
          fontWeight: FontWeight.bold,
          color: AppPalette.onSurface,
        ),
      ),
    );
  }
}

class _LabeledField extends StatelessWidget {
  const _LabeledField({required this.label, required this.child});
  final String label;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(top: 8),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(label,
              style: const TextStyle(
                  fontSize: 12, color: AppPalette.muted)),
          const SizedBox(height: 4),
          child,
        ],
      ),
    );
  }
}
