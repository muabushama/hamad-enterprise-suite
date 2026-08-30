import 'package:flutter/material.dart';
import 'package:hamad_hr_mobile/models/app_user.dart';
import 'package:hamad_hr_mobile/models/employee.dart';
import 'package:hamad_hr_mobile/services/hr_repository.dart';
import 'package:provider/provider.dart';

class EmployeeDetailPage extends StatelessWidget {
  const EmployeeDetailPage({
    super.key,
    required this.employeeId,
    required this.profile,
  });

  final String employeeId;
  final UserProfile profile;

  @override
  Widget build(BuildContext context) {
    final repo = context.watch<HrRepository>();
    final canEdit = profile.canManageHr;

    return Scaffold(
      appBar: AppBar(title: const Text('بيانات الموظف')),
      body: StreamBuilder<Employee?>(
        stream: repo.employeeStream(employeeId),
        builder: (context, snap) {
          if (snap.hasError) {
            return Center(child: Text('خطأ: ${snap.error}'));
          }
          if (!snap.hasData) {
            return const Center(child: CircularProgressIndicator());
          }
          final e = snap.data;
          if (e == null) {
            return const Center(child: Text('لا يوجد موظف بهذا المعرّف'));
          }
          return ListView(
            padding: const EdgeInsets.all(16),
            children: [
              ListTile(
                title: const Text('المعرّف'),
                subtitle: Text(e.id),
              ),
              ListTile(
                title: const Text('الاسم'),
                subtitle: Text(e.name),
              ),
              ListTile(
                title: const Text('القسم'),
                subtitle: Text(e.department),
              ),
              ListTile(
                title: const Text('الوظيفة'),
                subtitle: Text(e.position),
              ),
              ListTile(
                title: const Text('الهاتف'),
                subtitle: Text(e.phone.isEmpty ? '—' : e.phone),
              ),
              ListTile(
                title: const Text('الراتب'),
                subtitle: Text(e.salary.isEmpty ? '—' : e.salary),
              ),
              ListTile(
                title: const Text('الشفت'),
                subtitle: Text(e.shiftName?.isNotEmpty == true
                    ? e.shiftName!
                    : (e.shiftId ?? '—')),
              ),
              ListTile(
                title: const Text('الحالة'),
                subtitle: Text(e.status),
              ),
              const Divider(),
              ListTile(
                title: const Text('الحالة الاجتماعية'),
                subtitle: Text(e.maritalStatus ?? '—'),
              ),
              if (e.spouseName?.isNotEmpty == true)
                ListTile(
                  title: const Text('اسم الزوج/الزوجة'),
                  subtitle: Text(e.spouseName!),
                ),
              ListTile(
                title: const Text('عدد الأبناء'),
                subtitle: Text('${e.childrenCount}'),
              ),
              if (e.emergencyContactName?.isNotEmpty == true ||
                  e.emergencyContactPhone?.isNotEmpty == true)
                ListTile(
                  title: const Text('بيانات الطوارئ'),
                  subtitle: Text(
                    '${e.emergencyContactName ?? ''}'
                    '${e.emergencyContactPhone?.isNotEmpty == true ? ' - ${e.emergencyContactPhone}' : ''}',
                  ),
                ),
              if (e.joinDate != null && e.joinDate!.isNotEmpty)
                ListTile(
                  title: const Text('تاريخ الانضمام'),
                  subtitle: Text(e.joinDate!),
                ),
              if (e.loginEmail != null && e.loginEmail!.isNotEmpty)
                ListTile(
                  title: const Text('بريد الدخول'),
                  subtitle: Text(e.loginEmail!),
                ),
              if (canEdit) ...[
                const SizedBox(height: 16),
                FilledButton.icon(
                  onPressed: () => _edit(context, repo, e),
                  icon: const Icon(Icons.edit),
                  label: const Text('تعديل سريع'),
                ),
              ],
            ],
          );
        },
      ),
    );
  }

  Future<void> _edit(BuildContext context, HrRepository repo, Employee e) async {
    final name = TextEditingController(text: e.name);
    final dept = TextEditingController(text: e.department);
    final pos = TextEditingController(text: e.position);
    final phone = TextEditingController(text: e.phone);
    final salary = TextEditingController(text: e.salary);

    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('تعديل'),
        content: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              TextField(controller: name, decoration: const InputDecoration(labelText: 'الاسم')),
              TextField(controller: dept, decoration: const InputDecoration(labelText: 'القسم')),
              TextField(controller: pos, decoration: const InputDecoration(labelText: 'الوظيفة')),
              TextField(controller: phone, decoration: const InputDecoration(labelText: 'الهاتف')),
              TextField(controller: salary, decoration: const InputDecoration(labelText: 'الراتب')),
            ],
          ),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('إلغاء')),
          FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('حفظ')),
        ],
      ),
    );

    if (ok != true || !context.mounted) return;
    await repo.updateEmployee(e.id, {
      'name': name.text.trim(),
      'department': dept.text.trim(),
      'position': pos.text.trim(),
      'phone': phone.text.trim(),
      'salary': salary.text.trim(),
    });
    if (context.mounted) {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('تم الحفظ')));
    }
  }
}
