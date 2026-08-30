import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/material.dart';
import 'package:hamad_hr_mobile/models/app_user.dart';
import 'package:hamad_hr_mobile/services/hr_repository.dart';
import 'package:hamad_hr_mobile/theme/app_theme.dart';
import 'package:provider/provider.dart';

class ShiftsPage extends StatelessWidget {
  const ShiftsPage({super.key, required this.profile});

  final UserProfile profile;

  static const _weekDays = [
    {'key': 'sat', 'label': 'سبت'},
    {'key': 'sun', 'label': 'أحد'},
    {'key': 'mon', 'label': 'إثنين'},
    {'key': 'tue', 'label': 'ثلاثاء'},
    {'key': 'wed', 'label': 'أربعاء'},
    {'key': 'thu', 'label': 'خميس'},
    {'key': 'fri', 'label': 'جمعة'},
  ];

  @override
  Widget build(BuildContext context) {
    final repo = context.watch<HrRepository>();
    final canEdit = profile.canManageHr;

    return Stack(
      fit: StackFit.expand,
      children: [
        StreamBuilder<List<Map<String, dynamic>>>(
          stream: repo.shiftsStream(),
          builder: (context, snap) {
            if (!snap.hasData) {
              return const Center(child: CircularProgressIndicator());
            }
            final rows = snap.data!;
            return ListView(
              padding: const EdgeInsets.fromLTRB(16, 16, 16, 96),
              children: [
                const Text('الشفتات ومواعيد العمل',
                    style: TextStyle(
                        fontSize: 18,
                        fontWeight: FontWeight.bold,
                        color: AppPalette.onSurface)),
                const SizedBox(height: 12),
                if (rows.isEmpty)
                  _emptyState()
                else
                  ...rows.map((r) => Padding(
                        padding: const EdgeInsets.only(bottom: 12),
                        child: _ShiftCard(
                          shift: r,
                          canEdit: canEdit,
                          onEdit: () => _edit(context, repo, r),
                          onDelete: canEdit
                              ? () async {
                                  await FirebaseFirestore.instance
                                      .collection('shifts')
                                      .doc('${r['id']}')
                                      .delete();
                                }
                              : null,
                        ),
                      )),
              ],
            );
          },
        ),
        if (canEdit)
          Positioned(
            bottom: 16,
            left: 16,
            child: FloatingActionButton(
              onPressed: () => _edit(context, repo, null),
              backgroundColor: AppPalette.primary,
              child: const Icon(Icons.add, color: Colors.white),
            ),
          ),
      ],
    );
  }

  Widget _emptyState() {
    return Container(
      padding: const EdgeInsets.all(32),
      alignment: Alignment.center,
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: AppPalette.border),
      ),
      child: Column(
        children: [
          Icon(Icons.schedule_outlined,
              size: 48, color: AppPalette.muted.withValues(alpha: 0.4)),
          const SizedBox(height: 8),
          const Text('لا شفتات مسجّلة',
              style: TextStyle(color: AppPalette.muted)),
        ],
      ),
    );
  }

  Future<void> _edit(BuildContext context, HrRepository repo,
      Map<String, dynamic>? r) async {
    final isEdit = r != null;
    final name = TextEditingController(text: '${r?['name'] ?? ''}');
    final start = TextEditingController(text: '${r?['startTime'] ?? '08:00'}');
    final end = TextEditingController(text: '${r?['endTime'] ?? '16:00'}');
    final empCount = TextEditingController(text: '${r?['employeeCount'] ?? '0'}');
    final selectedDays = <String>{
      ...((r?['days'] as List?)?.cast<String>() ?? const ['sat', 'sun', 'mon', 'tue', 'wed'])
    };

    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(isEdit ? 'تعديل شفت' : 'شفت جديد'),
        content: SizedBox(
          width: 400,
          child: SingleChildScrollView(
            child: StatefulBuilder(
              builder: (ctx, setSt) => Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  TextField(
                      controller: name,
                      decoration: const InputDecoration(labelText: 'الاسم *')),
                  const SizedBox(height: 8),
                  Row(
                    children: [
                      Expanded(
                          child: TextField(
                              controller: start,
                              decoration: const InputDecoration(
                                  labelText: 'بداية HH:mm'))),
                      const SizedBox(width: 8),
                      Expanded(
                          child: TextField(
                              controller: end,
                              decoration: const InputDecoration(
                                  labelText: 'نهاية HH:mm'))),
                    ],
                  ),
                  const SizedBox(height: 8),
                  TextField(
                      controller: empCount,
                      keyboardType: TextInputType.number,
                      decoration: const InputDecoration(
                          labelText: 'عدد الموظفين')),
                  const SizedBox(height: 12),
                  const Text('أيام العمل',
                      style:
                          TextStyle(fontSize: 12, color: AppPalette.muted)),
                  const SizedBox(height: 6),
                  Wrap(
                    spacing: 6,
                    runSpacing: 6,
                    children: [
                      for (final d in _weekDays)
                        FilterChip(
                          label: Text('${d['label']}'),
                          selected: selectedDays.contains(d['key']),
                          onSelected: (v) {
                            setSt(() {
                              if (v) {
                                selectedDays.add(d['key']!);
                              } else {
                                selectedDays.remove(d['key']);
                              }
                            });
                          },
                        ),
                    ],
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

    if (ok != true || !context.mounted || name.text.trim().isEmpty) return;

    final data = {
      'name': name.text.trim(),
      'startTime': start.text.trim(),
      'endTime': end.text.trim(),
      'employeeCount': int.tryParse(empCount.text.trim()) ?? 0,
      'days': selectedDays.toList(),
      'updatedAt': FieldValue.serverTimestamp(),
    };

    if (!isEdit) {
      data['createdAt'] = FieldValue.serverTimestamp();
      await FirebaseFirestore.instance.collection('shifts').add(data);
    } else {
      await FirebaseFirestore.instance
          .collection('shifts')
          .doc('${r['id']}')
          .update(data);
    }
    if (context.mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(isEdit ? 'تم التعديل' : 'تم إضافة الشفت')),
      );
    }
  }
}

class _ShiftCard extends StatelessWidget {
  const _ShiftCard({
    required this.shift,
    required this.canEdit,
    required this.onEdit,
    this.onDelete,
  });

  final Map<String, dynamic> shift;
  final bool canEdit;
  final VoidCallback onEdit;
  final VoidCallback? onDelete;

  static const _dayLabels = {
    'sat': 'سبت',
    'sun': 'أحد',
    'mon': 'إثنين',
    'tue': 'ثلاثاء',
    'wed': 'أربعاء',
    'thu': 'خميس',
    'fri': 'جمعة',
  };

  @override
  Widget build(BuildContext context) {
    final name = '${shift['name'] ?? ''}';
    final start = '${shift['startTime'] ?? ''}';
    final end = '${shift['endTime'] ?? ''}';
    final empCount = shift['employeeCount'] ?? 0;
    final days = (shift['days'] as List?)?.cast<String>() ?? const [];

    return Container(
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: AppPalette.border),
      ),
      clipBehavior: Clip.antiAlias,
      child: IntrinsicHeight(
        child: Row(
          children: [
            // شريط بدء يسار (LTR للوقت)
            Container(
              width: 4,
              decoration: const BoxDecoration(color: AppPalette.primary),
            ),
            Expanded(
              child: Padding(
                padding: const EdgeInsets.all(14),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Row(
                      children: [
                        Container(
                          padding: const EdgeInsets.symmetric(
                              horizontal: 8, vertical: 4),
                          decoration: BoxDecoration(
                            color: AppPalette.mutedSoft,
                            borderRadius: BorderRadius.circular(6),
                          ),
                          child: Text(
                            start,
                            style: const TextStyle(
                                fontSize: 11,
                                fontFamily: 'monospace',
                                fontWeight: FontWeight.w600),
                          ),
                        ),
                        const Spacer(),
                        const Icon(Icons.access_time,
                            size: 16, color: AppPalette.muted),
                        const SizedBox(width: 6),
                        Text(name,
                            style: const TextStyle(
                                fontSize: 15,
                                fontWeight: FontWeight.bold,
                                color: AppPalette.onSurface)),
                      ],
                    ),
                    const SizedBox(height: 8),
                    Align(
                      alignment: AlignmentDirectional.centerEnd,
                      child: Text(
                        '$start - $end',
                        style: const TextStyle(
                            fontSize: 12,
                            fontFamily: 'monospace',
                            color: AppPalette.muted),
                      ),
                    ),
                    const SizedBox(height: 4),
                    Align(
                      alignment: AlignmentDirectional.centerEnd,
                      child: Text(
                        'عدد $empCount موظفين',
                        style: const TextStyle(
                            fontSize: 11, color: AppPalette.muted),
                      ),
                    ),
                    const SizedBox(height: 8),
                    Wrap(
                      alignment: WrapAlignment.end,
                      spacing: 4,
                      runSpacing: 4,
                      children: [
                        for (final d in days)
                          Container(
                            padding: const EdgeInsets.symmetric(
                                horizontal: 8, vertical: 2),
                            decoration: BoxDecoration(
                              color: AppPalette.tintBlue,
                              borderRadius: BorderRadius.circular(20),
                            ),
                            child: Text(
                              _dayLabels[d] ?? d,
                              style: const TextStyle(
                                  fontSize: 10,
                                  color: AppPalette.primary,
                                  fontWeight: FontWeight.w600),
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
                                    fontSize: 12,
                                    color: AppPalette.destructive)),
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
            ),
          ],
        ),
      ),
    );
  }
}
