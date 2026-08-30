import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/material.dart';
import 'package:hamad_hr_mobile/models/app_user.dart';
import 'package:hamad_hr_mobile/services/hr_repository.dart';
import 'package:hamad_hr_mobile/theme/app_theme.dart';
import 'package:intl/intl.dart';
import 'package:provider/provider.dart';

class HrPolicyPage extends StatelessWidget {
  const HrPolicyPage({super.key, required this.profile});
  final UserProfile profile;

  @override
  Widget build(BuildContext context) {
    final repo = context.watch<HrRepository>();
    final canEdit = profile.canManageHr;

    return Stack(
      fit: StackFit.expand,
      children: [
        ListView(
          padding: const EdgeInsets.fromLTRB(16, 16, 16, 96),
          children: [
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                if (canEdit)
                  OutlinedButton.icon(
                    onPressed: () =>
                        _editHoliday(context, repo, null),
                    icon: const Icon(Icons.add, size: 16),
                    label: const Text('فترة عطلة جديدة'),
                  ),
                const Expanded(
                  child: Padding(
                    padding: EdgeInsetsDirectional.only(start: 12),
                    child: Row(
                      mainAxisAlignment: MainAxisAlignment.end,
                      children: [
                        Text('السياسة والعطل',
                            style: TextStyle(
                                fontSize: 18,
                                fontWeight: FontWeight.bold,
                                color: AppPalette.onSurface)),
                        SizedBox(width: 6),
                        Icon(Icons.shield_outlined,
                            size: 18, color: AppPalette.muted),
                      ],
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 12),

            _GeneralSettingsCard(repo: repo, canEdit: canEdit),
            const SizedBox(height: 16),

            const Row(
              mainAxisAlignment: MainAxisAlignment.end,
              children: [
                Text('فترات الأعياد والإجازات',
                    style: TextStyle(
                        fontSize: 14,
                        fontWeight: FontWeight.bold,
                        color: AppPalette.onSurface)),
                SizedBox(width: 6),
                Icon(Icons.calendar_month,
                    size: 18, color: AppPalette.muted),
              ],
            ),
            const SizedBox(height: 12),

            StreamBuilder<List<Map<String, dynamic>>>(
              stream: repo.holidaysStream(),
              builder: (context, snap) {
                if (!snap.hasData) {
                  return const Center(child: CircularProgressIndicator());
                }
                final list = snap.data!;
                if (list.isEmpty) {
                  return Container(
                    padding: const EdgeInsets.all(24),
                    decoration: BoxDecoration(
                      color: Colors.white,
                      borderRadius: BorderRadius.circular(12),
                      border: Border.all(color: AppPalette.border),
                    ),
                    alignment: Alignment.center,
                    child: const Text('لا فترات عطل مسجّلة',
                        style: TextStyle(color: AppPalette.muted)),
                  );
                }
                return Column(
                  children: [
                    for (final h in list)
                      Padding(
                        padding: const EdgeInsets.only(bottom: 10),
                        child: _HolidayCard(
                          row: h,
                          canEdit: canEdit,
                          onEdit: () => _editHoliday(context, repo, h),
                          onDelete: () =>
                              repo.deleteHoliday('${h['id']}'),
                        ),
                      ),
                  ],
                );
              },
            ),
          ],
        ),
      ],
    );
  }

  Future<void> _editHoliday(BuildContext context, HrRepository repo,
      Map<String, dynamic>? r) async {
    final isEdit = r != null;
    final name = TextEditingController(text: '${r?['name'] ?? ''}');
    final from = TextEditingController(
        text: '${r?['fromDate'] ?? DateFormat('yyyy-MM-dd').format(DateTime.now())}');
    final to = TextEditingController(
        text: '${r?['toDate'] ?? DateFormat('yyyy-MM-dd').format(DateTime.now())}');
    final days = TextEditingController(text: '${r?['days'] ?? '1'}');
    final mult = TextEditingController(text: '${r?['salaryMultiplier'] ?? '2.0'}');
    String type = '${r?['type'] ?? 'public'}';

    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(isEdit ? 'تعديل العطلة' : 'فترة عطلة جديدة'),
        content: SizedBox(
          width: 400,
          child: SingleChildScrollView(
            child: StatefulBuilder(
              builder: (ctx, setSt) => Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  TextField(
                      controller: name,
                      decoration:
                          const InputDecoration(labelText: 'الاسم *')),
                  const SizedBox(height: 8),
                  Row(
                    children: [
                      Expanded(
                        child: TextField(
                            controller: from,
                            decoration: const InputDecoration(
                                labelText: 'من yyyy-MM-dd')),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: TextField(
                            controller: to,
                            decoration: const InputDecoration(
                                labelText: 'إلى yyyy-MM-dd')),
                      ),
                    ],
                  ),
                  const SizedBox(height: 8),
                  TextField(
                      controller: days,
                      keyboardType: TextInputType.number,
                      decoration:
                          const InputDecoration(labelText: 'عدد الأيام')),
                  const SizedBox(height: 8),
                  TextField(
                      controller: mult,
                      keyboardType: TextInputType.number,
                      decoration: const InputDecoration(
                          labelText: 'مضاعف الراتب أثناء العطلة')),
                  const SizedBox(height: 8),
                  DropdownButtonFormField<String>(
                    initialValue: type,
                    items: const [
                      DropdownMenuItem(
                          value: 'public', child: Text('عيد رسمي')),
                      DropdownMenuItem(
                          value: 'religious', child: Text('عيد ديني')),
                      DropdownMenuItem(
                          value: 'company', child: Text('عطلة شركة')),
                    ],
                    onChanged: (v) => setSt(() => type = v ?? 'public'),
                    decoration:
                        const InputDecoration(labelText: 'النوع'),
                  ),
                ],
              ),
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
    );

    if (ok != true) return;
    await repo.upsertHoliday(
      id: r?['id'],
      name: name.text.trim(),
      fromDate: from.text.trim(),
      toDate: to.text.trim(),
      days: int.tryParse(days.text.trim()) ?? 1,
      salaryMultiplier: double.tryParse(mult.text.trim()) ?? 2.0,
      type: type,
    );
  }
}

class _GeneralSettingsCard extends StatefulWidget {
  const _GeneralSettingsCard({required this.repo, required this.canEdit});
  final HrRepository repo;
  final bool canEdit;

  @override
  State<_GeneralSettingsCard> createState() => _GeneralSettingsCardState();
}

class _GeneralSettingsCardState extends State<_GeneralSettingsCard> {
  double _multiplier = 2.0;
  bool _hrApproval = true;
  int _maxPending = 50;
  bool _loaded = false;

  @override
  Widget build(BuildContext context) {
    return StreamBuilder<DocumentSnapshot<Map<String, dynamic>>>(
      stream: widget.repo.hrPolicyStream(),
      builder: (context, snap) {
        if (!_loaded && snap.hasData && snap.data!.data() != null) {
          final m = snap.data!.data()!;
          _multiplier = (m['holidaySalaryMultiplier'] as num?)?.toDouble() ?? 2.0;
          _hrApproval = m['leaveRequiresHrApproval'] as bool? ?? true;
          _maxPending = (m['maxPendingRequests'] as num?)?.toInt() ?? 50;
          _loaded = true;
        }
        return Container(
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(
            color: Colors.white,
            borderRadius: BorderRadius.circular(12),
            border: Border.all(color: AppPalette.border),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              const Align(
                alignment: Alignment.centerRight,
                child: Text('الإعدادات العامة',
                    style: TextStyle(
                        fontSize: 13,
                        fontWeight: FontWeight.bold,
                        color: AppPalette.onSurface)),
              ),
              const SizedBox(height: 12),
              _row(
                'مضاعف راتب الأعياد الافتراضي',
                TextField(
                  controller: TextEditingController(
                      text: _multiplier.toStringAsFixed(1)),
                  enabled: widget.canEdit,
                  keyboardType: TextInputType.number,
                  textAlign: TextAlign.left,
                  decoration: const InputDecoration(
                    isDense: true,
                  ),
                  onChanged: (v) =>
                      _multiplier = double.tryParse(v) ?? _multiplier,
                ),
              ),
              const SizedBox(height: 8),
              _row(
                'موافقة HR على طلبات الإجازة',
                Switch(
                  value: _hrApproval,
                  onChanged: widget.canEdit
                      ? (v) => setState(() => _hrApproval = v)
                      : null,
                ),
              ),
              const SizedBox(height: 8),
              _row(
                'حد الطلبات المعلَّقة في النظام',
                TextField(
                  controller:
                      TextEditingController(text: '$_maxPending'),
                  enabled: widget.canEdit,
                  keyboardType: TextInputType.number,
                  textAlign: TextAlign.left,
                  decoration: const InputDecoration(isDense: true),
                  onChanged: (v) =>
                      _maxPending = int.tryParse(v) ?? _maxPending,
                ),
              ),
              const SizedBox(height: 12),
              if (widget.canEdit)
                FilledButton(
                  onPressed: () async {
                    await FirebaseFirestore.instance
                        .doc('settings/hr_policy')
                        .set({
                      'holidaySalaryMultiplier': _multiplier,
                      'leaveRequiresHrApproval': _hrApproval,
                      'maxPendingRequests': _maxPending,
                      'updatedAt': FieldValue.serverTimestamp(),
                    }, SetOptions(merge: true));
                    if (context.mounted) {
                      ScaffoldMessenger.of(context).showSnackBar(
                          const SnackBar(
                              content:
                                  Text('تم حفظ الإعدادات العامة')));
                    }
                  },
                  child: const Text('حفظ الإعدادات العامة'),
                ),
            ],
          ),
        );
      },
    );
  }

  Widget _row(String label, Widget control) {
    return Row(
      children: [
        SizedBox(width: 90, child: control),
        Expanded(
          child: Text(label,
              textAlign: TextAlign.right,
              style: const TextStyle(
                  fontSize: 12, color: AppPalette.muted)),
        ),
      ],
    );
  }
}

class _HolidayCard extends StatelessWidget {
  const _HolidayCard({
    required this.row,
    required this.canEdit,
    this.onEdit,
    this.onDelete,
  });
  final Map<String, dynamic> row;
  final bool canEdit;
  final VoidCallback? onEdit;
  final VoidCallback? onDelete;

  String _typeLabel(String t) {
    switch (t) {
      case 'religious':
        return 'عيد ديني';
      case 'company':
        return 'عطلة شركة';
      case 'public':
      default:
        return 'عيد رسمي';
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = '${row['type'] ?? 'public'}';
    final isEid = '${row['name'] ?? ''}'.contains('عيد');
    final emoji = isEid ? '🌙' : '🎉';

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
              Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Container(
                    padding: const EdgeInsets.symmetric(
                        horizontal: 8, vertical: 2),
                    decoration: BoxDecoration(
                      color: AppPalette.tintOrange,
                      borderRadius: BorderRadius.circular(20),
                    ),
                    child: Text(_typeLabel(t),
                        style: const TextStyle(
                            fontSize: 10,
                            color: AppPalette.warning,
                            fontWeight: FontWeight.w600)),
                  ),
                  const SizedBox(height: 6),
                  Container(
                    padding: const EdgeInsets.symmetric(
                        horizontal: 8, vertical: 2),
                    decoration: BoxDecoration(
                      color: AppPalette.mutedSoft,
                      borderRadius: BorderRadius.circular(20),
                    ),
                    child: Text('(${row['days']} أيام)',
                        style: const TextStyle(
                            fontSize: 10, color: AppPalette.muted)),
                  ),
                ],
              ),
              const Spacer(),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.end,
                  children: [
                    Row(
                      mainAxisAlignment: MainAxisAlignment.end,
                      children: [
                        Text('${row['name']}',
                            style: const TextStyle(
                                fontSize: 14,
                                fontWeight: FontWeight.bold)),
                        const SizedBox(width: 6),
                        Text(emoji, style: const TextStyle(fontSize: 16)),
                      ],
                    ),
                    const SizedBox(height: 4),
                    Text('${row['fromDate']}',
                        style: const TextStyle(
                            fontSize: 11,
                            fontFamily: 'monospace',
                            color: AppPalette.muted)),
                    Text('→ ${row['toDate']}',
                        style: const TextStyle(
                            fontSize: 11,
                            fontFamily: 'monospace',
                            color: AppPalette.muted)),
                    const SizedBox(height: 6),
                    Container(
                      padding: const EdgeInsets.symmetric(
                          horizontal: 8, vertical: 4),
                      decoration: BoxDecoration(
                        color: AppPalette.tintOrange,
                        borderRadius: BorderRadius.circular(20),
                      ),
                      child: Text(
                          '🔥 العمل في العطلة = ${row['salaryMultiplier']}× راتب',
                          style: const TextStyle(
                              fontSize: 10,
                              color: AppPalette.warning,
                              fontWeight: FontWeight.w600)),
                    ),
                  ],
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
    );
  }
}
