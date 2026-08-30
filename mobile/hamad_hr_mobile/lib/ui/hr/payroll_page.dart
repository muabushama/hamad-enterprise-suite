import 'package:flutter/material.dart';
import 'package:hamad_hr_mobile/models/app_user.dart';
import 'package:hamad_hr_mobile/models/employee.dart';
import 'package:hamad_hr_mobile/services/hr_repository.dart';
import 'package:hamad_hr_mobile/theme/app_theme.dart';
import 'package:provider/provider.dart';

class PayrollPage extends StatefulWidget {
  const PayrollPage({super.key, required this.profile});
  final UserProfile profile;

  @override
  State<PayrollPage> createState() => _PayrollPageState();
}

class _PayrollPageState extends State<PayrollPage> {
  String _monthFilter = _now();
  String? _empFilter;

  static String _now() {
    final n = DateTime.now();
    return '${n.year}-${n.month.toString().padLeft(2, '0')}';
  }

  @override
  Widget build(BuildContext context) {
    final repo = context.watch<HrRepository>();
    final canHr = widget.profile.canManageHr;
    final empFilterScope = canHr ? null : widget.profile.employeeId;

    return Stack(
      fit: StackFit.expand,
      children: [
        StreamBuilder<List<Map<String, dynamic>>>(
          stream: repo.payrollStream(forEmployeeId: empFilterScope),
          builder: (context, snap) {
            if (!snap.hasData) {
              return const Center(child: CircularProgressIndicator());
            }
            var rows = snap.data!;
            if (_monthFilter.isNotEmpty) {
              rows = rows
                  .where((r) => '${r['month']}' == _monthFilter)
                  .toList();
            }
            if (_empFilter != null && _empFilter!.isNotEmpty) {
              rows = rows
                  .where((r) => '${r['employeeId']}' == _empFilter)
                  .toList();
            }

            return ListView(
              padding: const EdgeInsets.fromLTRB(16, 16, 16, 96),
              children: [
                const Row(
                  mainAxisAlignment: MainAxisAlignment.end,
                  children: [
                    Text('الرواتب',
                        style: TextStyle(
                            fontSize: 18,
                            fontWeight: FontWeight.bold,
                            color: AppPalette.onSurface)),
                    SizedBox(width: 6),
                    Icon(Icons.payments_outlined,
                        size: 18, color: AppPalette.muted),
                  ],
                ),
                const SizedBox(height: 12),
                Row(
                  mainAxisAlignment: MainAxisAlignment.end,
                  children: [
                    _FilterPill(
                      icon: Icons.calendar_month,
                      label: 'الشهر: $_monthFilter',
                      onTap: _pickMonth,
                    ),
                    const SizedBox(width: 8),
                    _FilterPill(
                      icon: Icons.filter_alt_outlined,
                      label: _empFilter == null ? 'كل الموظفين' : 'موظف محدد',
                      onTap: () => _pickEmp(repo),
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                if (rows.isEmpty)
                  _empty()
                else
                  ...rows.map((r) => Padding(
                        padding: const EdgeInsets.only(bottom: 10),
                        child: _PayrollCard(
                          row: r,
                          canEdit: canHr,
                          onEdit: canHr ? () => _edit(repo, r) : null,
                          onDelete: canHr
                              ? () => repo.deletePayrollLine('${r['id']}')
                              : null,
                        ),
                      )),
              ],
            );
          },
        ),
        if (canHr)
          Positioned.directional(
            textDirection: Directionality.of(context),
            bottom: 16,
            start: 16,
            child: FloatingActionButton(
              onPressed: () => _edit(repo, null),
              child: const Icon(Icons.add),
            ),
          ),
      ],
    );
  }

  Widget _empty() {
    return Container(
      padding: const EdgeInsets.all(32),
      alignment: Alignment.center,
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: AppPalette.border),
      ),
      child: const Text('لا بيانات رواتب لهذا الشهر',
          style: TextStyle(color: AppPalette.muted)),
    );
  }

  Future<void> _pickMonth() async {
    final ctl = TextEditingController(text: _monthFilter);
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('اختر الشهر'),
        content: TextField(
          controller: ctl,
          decoration:
              const InputDecoration(labelText: 'YYYY-MM', hintText: '2026-04'),
        ),
        actions: [
          TextButton(
              onPressed: () => Navigator.pop(ctx, false),
              child: const Text('إلغاء')),
          FilledButton(
              onPressed: () => Navigator.pop(ctx, true),
              child: const Text('تأكيد')),
        ],
      ),
    );
    if (ok == true) setState(() => _monthFilter = ctl.text.trim());
  }

  Future<void> _pickEmp(HrRepository repo) async {
    final emps = await repo.employeesStream().first;
    if (!mounted) return;
    showModalBottomSheet(
      context: context,
      builder: (_) => SafeArea(
        child: ListView(
          shrinkWrap: true,
          children: [
            ListTile(
              title: const Text('كل الموظفين'),
              onTap: () {
                setState(() => _empFilter = null);
                Navigator.pop(context);
              },
            ),
            for (final e in emps)
              ListTile(
                title: Text(e.name),
                onTap: () {
                  setState(() => _empFilter = e.id);
                  Navigator.pop(context);
                },
              ),
          ],
        ),
      ),
    );
  }

  Future<void> _edit(HrRepository repo, Map<String, dynamic>? r) async {
    final isEdit = r != null;
    Employee? selected;
    if (isEdit) {
      final emps = await repo.employeesStream().first;
      try {
        selected = emps.firstWhere((e) => e.id == r['employeeId']);
      } catch (_) {}
    }
    final month =
        TextEditingController(text: '${r?['month'] ?? _monthFilter}');
    final baseSalary = TextEditingController(
        text: '${r?['baseSalary'] ?? r?['amount'] ?? ''}');
    final allowances =
        TextEditingController(text: '${r?['allowances'] ?? ''}');
    final incentives =
        TextEditingController(text: '${r?['incentives'] ?? ''}');
    final deductions =
        TextEditingController(text: '${r?['deductions'] ?? ''}');
    final netAmount =
        TextEditingController(text: '${r?['netAmount'] ?? r?['amount'] ?? ''}');
    final notes = TextEditingController(text: '${r?['notes'] ?? ''}');
    const currency = 'EGP';
    String status = '${r?['status'] ?? 'active'}';

    double readMoney(TextEditingController c) =>
        double.tryParse(c.text.trim().replaceAll(',', '')) ?? 0;

    void recalc() {
      final net = readMoney(baseSalary) +
          readMoney(allowances) +
          readMoney(incentives) -
          readMoney(deductions);
      netAmount.text = net <= 0
          ? ''
          : net.toStringAsFixed(net.truncateToDouble() == net ? 0 : 2);
    }

    if (!mounted) return;
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setS) => AlertDialog(
          title: Text(isEdit ? 'تعديل بند راتب' : 'بند راتب جديد'),
          content: SizedBox(
            width: 380,
            child: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  StreamBuilder<List<Employee>>(
                    stream: repo.employeesStream(),
                    builder: (c, snap) {
                      final list = snap.data ?? [];
                      return DropdownButtonFormField<Employee>(
                        initialValue: selected,
                        decoration:
                            const InputDecoration(labelText: 'الموظف *'),
                        items: list
                            .map((e) => DropdownMenuItem(
                                value: e, child: Text(e.name)))
                            .toList(),
                        onChanged: (v) => setS(() => selected = v),
                      );
                    },
                  ),
                  TextField(
                    controller: month,
                    decoration: const InputDecoration(
                        labelText: 'الشهر (yyyy-MM)'),
                  ),
                  TextField(
                    controller: baseSalary,
                    keyboardType: TextInputType.number,
                    onChanged: (_) => recalc(),
                    decoration:
                        const InputDecoration(labelText: 'الراتب الأساسي'),
                  ),
                  TextField(
                    controller: allowances,
                    keyboardType: TextInputType.number,
                    onChanged: (_) => recalc(),
                    decoration:
                        const InputDecoration(labelText: 'البدلات / الإضافات'),
                  ),
                  TextField(
                    controller: incentives,
                    keyboardType: TextInputType.number,
                    onChanged: (_) => recalc(),
                    decoration:
                        const InputDecoration(labelText: 'الحوافز / المكافآت'),
                  ),
                  TextField(
                    controller: deductions,
                    keyboardType: TextInputType.number,
                    onChanged: (_) => recalc(),
                    decoration:
                        const InputDecoration(labelText: 'الخصومات'),
                  ),
                  TextField(
                    controller: netAmount,
                    keyboardType: TextInputType.number,
                    decoration:
                        const InputDecoration(labelText: 'صافي الراتب'),
                  ),
                  const TextField(
                    enabled: false,
                    decoration: InputDecoration(
                      labelText: 'العملة',
                      hintText: 'جنيه مصري (EGP)',
                    ),
                  ),
                  DropdownButtonFormField<String>(
                    initialValue: status,
                    decoration:
                        const InputDecoration(labelText: 'الحالة'),
                    items: const [
                      DropdownMenuItem(value: 'active', child: Text('نشط')),
                      DropdownMenuItem(value: 'paid', child: Text('مدفوع')),
                      DropdownMenuItem(value: 'hold', child: Text('معلّق')),
                    ],
                    onChanged: (v) => setS(() => status = v ?? 'active'),
                  ),
                  TextField(
                    controller: notes,
                    decoration:
                        const InputDecoration(labelText: 'ملاحظات'),
                    maxLines: 2,
                  ),
                ],
              ),
            ),
          ),
          actions: [
            TextButton(
                onPressed: () => Navigator.pop(ctx, false),
                child: const Text('إلغاء')),
            FilledButton(
                onPressed: () => Navigator.pop(ctx, true),
                child: const Text('حفظ')),
          ],
        ),
      ),
    );

    if (ok != true || !mounted) return;
    if (selected == null ||
        month.text.trim().isEmpty ||
        (baseSalary.text.trim().isEmpty && netAmount.text.trim().isEmpty)) {
      return;
    }
    if (netAmount.text.trim().isEmpty) recalc();
    final net = netAmount.text.trim();
    if (isEdit) {
      await repo.updatePayrollLine('${r['id']}', {
        'employeeId': selected!.id,
        'employeeName': selected!.name,
        'month': month.text.trim(),
        'amount': net,
        'currency': currency,
        'baseSalary': baseSalary.text.trim(),
        'allowances': allowances.text.trim(),
        'incentives': incentives.text.trim(),
        'deductions': deductions.text.trim(),
        'netAmount': net,
        'status': status,
        'notes': notes.text.trim(),
      });
    } else {
      await repo.addPayrollLine(
        employeeId: selected!.id,
        employeeName: selected!.name,
        month: month.text.trim(),
        amount: net,
        currency: currency,
        baseSalary: baseSalary.text.trim(),
        allowances: allowances.text.trim(),
        incentives: incentives.text.trim(),
        deductions: deductions.text.trim(),
        netAmount: net,
        status: status,
        notes: notes.text.trim(),
      );
    }
  }
}

class _PayrollCard extends StatelessWidget {
  const _PayrollCard({
    required this.row,
    required this.canEdit,
    this.onEdit,
    this.onDelete,
  });
  final Map<String, dynamic> row;
  final bool canEdit;
  final VoidCallback? onEdit;
  final VoidCallback? onDelete;

  @override
  Widget build(BuildContext context) {
    final amount = '${row['netAmount'] ?? row['amount'] ?? '0'}';
    final notes = '${row['notes'] ?? ''}';
    final status = '${row['status'] ?? 'active'}';
    final baseSalary = '${row['baseSalary'] ?? row['amount'] ?? ''}';
    final allowances = '${row['allowances'] ?? ''}';
    final incentives = '${row['incentives'] ?? ''}';
    final deductions = '${row['deductions'] ?? ''}';

    return Container(
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: AppPalette.border),
      ),
      padding: const EdgeInsets.all(14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Container(
                padding:
                    const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                decoration: BoxDecoration(
                  color: AppPalette.tintBlue,
                  borderRadius: BorderRadius.circular(10),
                ),
                child: Column(
                  children: [
                    Text(amount,
                        style: const TextStyle(
                            fontSize: 14,
                            fontWeight: FontWeight.bold,
                            color: AppPalette.onSurface)),
                    const SizedBox(height: 2),
                    const Text('جنيه مصري (EGP)',
                        style: const TextStyle(
                            fontSize: 9, color: AppPalette.muted)),
                  ],
                ),
              ),
              const Spacer(),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.end,
                  children: [
                    Row(
                      mainAxisAlignment: MainAxisAlignment.end,
                      children: [
                        Text('${row['employeeName'] ?? ''}',
                            style: const TextStyle(
                                fontSize: 14,
                                fontWeight: FontWeight.bold)),
                        const SizedBox(width: 6),
                        const Text('💰', style: TextStyle(fontSize: 16)),
                      ],
                    ),
                    const SizedBox(height: 4),
                    Row(
                      mainAxisAlignment: MainAxisAlignment.end,
                      children: [
                        Container(
                          padding: const EdgeInsets.symmetric(
                              horizontal: 8, vertical: 2),
                          decoration: BoxDecoration(
                            color: status == 'paid'
                                ? AppPalette.tintGreen
                                : AppPalette.tintBlue,
                            borderRadius: BorderRadius.circular(20),
                          ),
                          child: Text(
                              status == 'paid' ? 'مدفوع' : 'نشط',
                              style: TextStyle(
                                  fontSize: 10,
                                  color: status == 'paid'
                                      ? AppPalette.success
                                      : AppPalette.secondary)),
                        ),
                        const SizedBox(width: 6),
                        Container(
                          padding: const EdgeInsets.symmetric(
                              horizontal: 8, vertical: 2),
                          decoration: BoxDecoration(
                            color: AppPalette.mutedSoft,
                            borderRadius: BorderRadius.circular(20),
                          ),
                          child: Text('${row['month']}',
                              style: const TextStyle(
                                  fontSize: 10,
                                  fontFamily: 'monospace',
                                  color: AppPalette.muted)),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
            ],
          ),
          if (notes.isNotEmpty) ...[
            const SizedBox(height: 8),
            Container(
              padding: const EdgeInsets.all(10),
              decoration: BoxDecoration(
                color: AppPalette.surface,
                borderRadius: BorderRadius.circular(8),
              ),
              child: Row(
                mainAxisAlignment: MainAxisAlignment.end,
                children: [
                  Expanded(
                    child: Text('ملاحظات: $notes',
                        textAlign: TextAlign.right,
                        style: const TextStyle(
                            fontSize: 11, color: AppPalette.onSurface)),
                  ),
                  const SizedBox(width: 6),
                  const Icon(Icons.notes,
                      size: 14, color: AppPalette.muted),
                ],
              ),
            ),
          ],
          const SizedBox(height: 8),
          Wrap(
            alignment: WrapAlignment.end,
            spacing: 6,
            runSpacing: 6,
            children: [
              _MiniMoney(label: 'أساسي', value: baseSalary, color: AppPalette.primary),
              _MiniMoney(label: 'بدلات', value: allowances, color: AppPalette.info),
              _MiniMoney(label: 'حوافز', value: incentives, color: AppPalette.success),
              _MiniMoney(label: 'خصومات', value: deductions, color: AppPalette.destructive),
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
    );
  }
}

class _MiniMoney extends StatelessWidget {
  const _MiniMoney({
    required this.label,
    required this.value,
    required this.color,
  });

  final String label;
  final String value;
  final Color color;

  @override
  Widget build(BuildContext context) {
    final display = value.trim().isEmpty ? '0' : value;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.08),
        borderRadius: BorderRadius.circular(20),
      ),
      child: Text(
        '$label: $display',
        style: TextStyle(
          fontSize: 10,
          color: color,
          fontWeight: FontWeight.w600,
        ),
      ),
    );
  }
}

class _FilterPill extends StatelessWidget {
  const _FilterPill({required this.icon, required this.label, this.onTap});
  final IconData icon;
  final String label;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(20),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(20),
          border: Border.all(color: AppPalette.border),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(icon, size: 14, color: AppPalette.muted),
            const SizedBox(width: 4),
            Text(label,
                style: const TextStyle(
                    fontSize: 11, color: AppPalette.onSurface)),
          ],
        ),
      ),
    );
  }
}
