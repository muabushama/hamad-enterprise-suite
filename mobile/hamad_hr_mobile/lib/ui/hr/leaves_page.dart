import 'package:flutter/material.dart';
import 'package:hamad_hr_mobile/models/app_user.dart';
import 'package:hamad_hr_mobile/models/employee.dart';
import 'package:hamad_hr_mobile/services/hr_repository.dart';
import 'package:hamad_hr_mobile/theme/app_theme.dart';
import 'package:provider/provider.dart';
import 'package:intl/intl.dart';

class LeavesPage extends StatefulWidget {
  const LeavesPage({super.key, required this.profile});
  final UserProfile profile;

  @override
  State<LeavesPage> createState() => _LeavesPageState();
}

class _LeavesPageState extends State<LeavesPage> {
  String _statusFilter = 'all';
  String _typeFilter = 'all';
  final String _periodFilter = 'all';

  static const Map<String, String> _typeLabels = {
    'annual': 'سنوية',
    'sick': 'مرضية',
    'urgent': 'طارئة',
    'unpaid': 'بدون راتب',
    'maternity': 'أمومة',
    'seasonal': 'موسمية/أعياد',
  };

  static const Map<String, String> _typeIcons = {
    'annual': '🌴',
    'sick': '🏥',
    'urgent': '⚡',
    'unpaid': '💰',
    'maternity': '🍼',
    'seasonal': '🎉',
  };

  Color _statusColor(String s) {
    switch (s) {
      case 'approved':
        return AppPalette.success;
      case 'rejected':
        return AppPalette.destructive;
      case 'postponed':
        return AppPalette.warning;
      case 'pending':
      default:
        return AppPalette.muted;
    }
  }

  String _statusLabel(String s) {
    switch (s) {
      case 'approved':
        return 'موافق';
      case 'rejected':
        return 'مرفوض';
      case 'postponed':
        return 'معلق';
      case 'pending':
      default:
        return 'قيد المراجعة';
    }
  }

  @override
  Widget build(BuildContext context) {
    final repo = context.watch<HrRepository>();
    final profile = widget.profile;
    final empFilter = profile.canManageHr ? null : profile.employeeId;
    final canHr = profile.canManageHr;

    return Stack(
      fit: StackFit.expand,
      children: [
        StreamBuilder<List<Map<String, dynamic>>>(
          stream: repo.leavesStream(forEmployeeId: empFilter),
          builder: (context, snap) {
            if (!snap.hasData) {
              return const Center(child: CircularProgressIndicator());
            }
            var rows = snap.data!;
            if (_statusFilter != 'all') {
              rows = rows.where((r) => '${r['status']}' == _statusFilter).toList();
            }
            if (_typeFilter != 'all') {
              rows =
                  rows.where((r) => '${r['leaveType']}' == _typeFilter).toList();
            }

            return ListView(
              padding: const EdgeInsets.fromLTRB(16, 16, 16, 96),
              children: [
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    if (canHr)
                      OutlinedButton.icon(
                        onPressed: () => _editLeave(context, repo, null),
                        icon: const Icon(Icons.add, size: 16),
                        label: const Text('تسجيل طلب (HR)'),
                      ),
                    const Expanded(
                      child: Padding(
                        padding: EdgeInsetsDirectional.only(start: 12),
                        child: Text(
                          'الإجازات — إدارة كاملة',
                          textAlign: TextAlign.right,
                          style: TextStyle(
                              fontSize: 18,
                              fontWeight: FontWeight.bold,
                              color: AppPalette.onSurface),
                        ),
                      ),
                    ),
                  ],
                ),
                if (canHr) ...[
                  const SizedBox(height: 12),
                  Container(
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(
                      color: AppPalette.tintBlue,
                      borderRadius: BorderRadius.circular(12),
                      border:
                          Border.all(color: AppPalette.secondary.withValues(alpha: 0.3)),
                    ),
                    child: Row(
                      children: const [
                        Icon(Icons.info_outline,
                            size: 16, color: AppPalette.secondary),
                        SizedBox(width: 8),
                        Expanded(
                          child: Text(
                            'HR يمكنه: إضافة / تعديل / حذف / موافقة / رفض / تأجيل + متابعة الرصيد لكل موظف.',
                            textAlign: TextAlign.right,
                            style: TextStyle(
                                fontSize: 11, color: AppPalette.secondary),
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
                const SizedBox(height: 12),
                _HolidaysAccordion(repo: repo, canEdit: canHr),
                const SizedBox(height: 12),
                Row(
                  mainAxisAlignment: MainAxisAlignment.end,
                  children: [
                    _FilterPill(
                      icon: Icons.calendar_today,
                      label: _periodLabel(),
                      onTap: () {},
                    ),
                    const SizedBox(width: 6),
                    _FilterPill(
                      icon: Icons.filter_alt_outlined,
                      label: _typeFilter == 'all'
                          ? 'كل الأنواع'
                          : (_typeLabels[_typeFilter] ?? _typeFilter),
                      onTap: () => _showTypeFilter(),
                    ),
                    const SizedBox(width: 6),
                    _FilterPill(
                      icon: Icons.tune,
                      label: _statusFilter == 'all'
                          ? 'كل الحالات'
                          : _statusLabel(_statusFilter),
                      onTap: () => _showStatusFilter(),
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                if (rows.isEmpty)
                  _empty()
                else
                  ...rows.map((r) => Padding(
                        padding: const EdgeInsets.only(bottom: 10),
                        child: _LeaveCard(
                          row: r,
                          typeLabel: _typeLabels[r['leaveType']] ?? 'سنوية',
                          typeIcon:
                              _typeIcons[r['leaveType']] ?? '🌴',
                          statusColor:
                              _statusColor('${r['status'] ?? 'pending'}'),
                          statusLabel:
                              _statusLabel('${r['status'] ?? 'pending'}'),
                          canHr: canHr,
                          onApprove: canHr
                              ? () => repo.setLeaveStatus(
                                  '${r['id']}', 'approved')
                              : null,
                          onReject: canHr
                              ? () => repo.setLeaveStatus(
                                  '${r['id']}', 'rejected')
                              : null,
                          onPostpone: canHr
                              ? () => repo.setLeaveStatus(
                                  '${r['id']}', 'postponed')
                              : null,
                          onEdit: canHr
                              ? () => _editLeave(context, repo, r)
                              : null,
                          onDelete: canHr
                              ? () => repo.deleteLeave('${r['id']}')
                              : null,
                        ),
                      )),
              ],
            );
          },
        ),
        if (profile.isEmployee && (profile.employeeId?.isNotEmpty ?? false))
          Positioned.directional(
            textDirection: Directionality.of(context),
            bottom: 16,
            start: 16,
            child: FloatingActionButton(
              onPressed: () => _editLeave(context, repo, null),
              child: const Icon(Icons.add),
            ),
          ),
      ],
    );
  }

  String _periodLabel() {
    switch (_periodFilter) {
      case 'thisMonth':
        return 'هذا الشهر';
      case 'thisWeek':
        return 'هذا الأسبوع';
      default:
        return 'الفترة';
    }
  }

  void _showStatusFilter() {
    showModalBottomSheet(
      context: context,
      builder: (_) => SafeArea(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            for (final s in const [
              ['all', 'كل الحالات'],
              ['pending', 'قيد المراجعة'],
              ['approved', 'موافق'],
              ['rejected', 'مرفوض'],
              ['postponed', 'معلق'],
            ])
              ListTile(
                title: Text(s[1]),
                onTap: () {
                  setState(() => _statusFilter = s[0]);
                  Navigator.pop(context);
                },
              ),
          ],
        ),
      ),
    );
  }

  void _showTypeFilter() {
    showModalBottomSheet(
      context: context,
      builder: (_) => SafeArea(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            ListTile(
              title: const Text('كل الأنواع'),
              onTap: () {
                setState(() => _typeFilter = 'all');
                Navigator.pop(context);
              },
            ),
            for (final e in _typeLabels.entries)
              ListTile(
                leading: Text(_typeIcons[e.key] ?? '🌴',
                    style: const TextStyle(fontSize: 18)),
                title: Text(e.value),
                onTap: () {
                  setState(() => _typeFilter = e.key);
                  Navigator.pop(context);
                },
              ),
          ],
        ),
      ),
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
      child: const Text('لا طلبات إجازة',
          style: TextStyle(color: AppPalette.muted)),
    );
  }

  Future<void> _editLeave(
      BuildContext context, HrRepository repo, Map<String, dynamic>? r) async {
    final isEdit = r != null;
    final profile = widget.profile;
    final canHr = profile.canManageHr;

    List<Employee> emps = [];
    if (canHr) {
      emps = await repo.employeesStream().first;
    }
    if (!context.mounted) return;

    String? selectedEmpId =
        canHr ? '${r?['employeeId'] ?? ''}' : profile.employeeId;
    String selectedEmpName =
        canHr ? '${r?['employeeName'] ?? ''}' : profile.displayName;
    String type = '${r?['leaveType'] ?? 'annual'}';
    bool isPaid = (r?['isPaid'] as bool?) ?? true;
    final fromCtl = TextEditingController(text: '${r?['fromDate'] ?? ''}');
    final toCtl = TextEditingController(text: '${r?['toDate'] ?? ''}');
    Future<void> pickDate(TextEditingController ctl) async {
      final now = DateTime.now();
      final initial = DateTime.tryParse(ctl.text.trim()) ?? now;
      final picked = await showDatePicker(
        context: context,
        initialDate: initial,
        firstDate: DateTime(2020),
        lastDate: DateTime(2100),
      );
      if (picked != null) {
        ctl.text = DateFormat('yyyy-MM-dd').format(picked);
      }
    }

    final reasonCtl = TextEditingController(text: '${r?['reason'] ?? ''}');
    final daysCtl =
        TextEditingController(text: '${r?['days'] ?? ''}');

    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(isEdit ? 'تعديل الطلب' : 'طلب إجازة جديد'),
        content: SizedBox(
          width: 420,
          child: SingleChildScrollView(
            child: StatefulBuilder(
              builder: (ctx, setSt) => Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  if (canHr)
                    DropdownButtonFormField<String>(
                      initialValue:
                          selectedEmpId?.isEmpty == true ? null : selectedEmpId,
                      items: [
                        for (final e in emps)
                          DropdownMenuItem(
                              value: e.id, child: Text(e.name)),
                      ],
                      onChanged: (v) => setSt(() {
                        selectedEmpId = v;
                        selectedEmpName =
                            emps.firstWhere((e) => e.id == v).name;
                      }),
                      decoration:
                          const InputDecoration(labelText: 'الموظف *'),
                    ),
                  const SizedBox(height: 8),
                  DropdownButtonFormField<String>(
                    initialValue: type,
                    items: [
                      for (final e in _typeLabels.entries)
                        DropdownMenuItem(
                            value: e.key, child: Text(e.value)),
                    ],
                    onChanged: (v) => setSt(() => type = v ?? 'annual'),
                    decoration:
                        const InputDecoration(labelText: 'نوع الإجازة'),
                  ),
                  const SizedBox(height: 8),
                  Row(
                    children: [
                      Expanded(
                        child: TextField(
                          controller: fromCtl,
                          readOnly: true,
                          onTap: () => pickDate(fromCtl),
                          decoration: const InputDecoration(
                            labelText: 'من (yyyy-MM-dd)',
                            suffixIcon: Icon(Icons.calendar_today_outlined),
                          ),
                        ),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: TextField(
                          controller: toCtl,
                          readOnly: true,
                          onTap: () => pickDate(toCtl),
                          decoration: const InputDecoration(
                            labelText: 'إلى (yyyy-MM-dd)',
                            suffixIcon: Icon(Icons.calendar_today_outlined),
                          ),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 8),
                  TextField(
                    controller: daysCtl,
                    keyboardType: TextInputType.number,
                    decoration:
                        const InputDecoration(labelText: 'عدد الأيام'),
                  ),
                  const SizedBox(height: 8),
                  TextField(
                    controller: reasonCtl,
                    maxLines: 3,
                    decoration: const InputDecoration(labelText: 'السبب'),
                  ),
                  const SizedBox(height: 8),
                  SwitchListTile(
                    value: isPaid,
                    onChanged: (v) => setSt(() => isPaid = v),
                    title: const Text('مدفوعة الراتب'),
                    contentPadding: EdgeInsets.zero,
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
              child: Text(isEdit ? 'حفظ' : 'إرسال')),
        ],
      ),
    );

    if (ok != true || !context.mounted) return;
    if (selectedEmpId == null || selectedEmpId!.isEmpty) return;
    final days = int.tryParse(daysCtl.text.trim());

    if (isEdit) {
      await repo.updateLeave('${r['id']}', {
        'employeeId': selectedEmpId,
        'employeeName': selectedEmpName,
        'leaveType': type,
        'isPaid': isPaid,
        'fromDate': fromCtl.text.trim(),
        'toDate': toCtl.text.trim(),
        'reason': reasonCtl.text.trim(),
        if (days != null) 'days': days,
      });
    } else {
      await repo.submitLeave(
        employeeId: selectedEmpId!,
        employeeName: selectedEmpName,
        fromDate: fromCtl.text.trim(),
        toDate: toCtl.text.trim(),
        reason: reasonCtl.text.trim(),
        leaveType: type,
        isPaid: isPaid,
        days: days,
      );
      // HR-created leaves can be auto-approved
      if (canHr) {
        // get the latest doc id for this employee created moments ago
        // (skip since we don't return id from submitLeave; admin can approve manually)
      }
    }
    if (context.mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(isEdit ? 'تم التعديل' : 'تم إرسال الطلب')),
      );
    }
  }
}

class _LeaveCard extends StatelessWidget {
  const _LeaveCard({
    required this.row,
    required this.typeLabel,
    required this.typeIcon,
    required this.statusColor,
    required this.statusLabel,
    required this.canHr,
    this.onApprove,
    this.onReject,
    this.onPostpone,
    this.onEdit,
    this.onDelete,
  });

  final Map<String, dynamic> row;
  final String typeLabel;
  final String typeIcon;
  final Color statusColor;
  final String statusLabel;
  final bool canHr;
  final VoidCallback? onApprove;
  final VoidCallback? onReject;
  final VoidCallback? onPostpone;
  final VoidCallback? onEdit;
  final VoidCallback? onDelete;

  Widget _chip(String text, Color color, {Color? bg}) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
      decoration: BoxDecoration(
        color: bg ?? color.withValues(alpha: 0.1),
        borderRadius: BorderRadius.circular(20),
      ),
      child: Text(text,
          style: TextStyle(
              fontSize: 10, color: color, fontWeight: FontWeight.w600)),
    );
  }

  Widget _smallBtn(IconData icon, Color color, VoidCallback? onTap) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(6),
      child: Container(
        width: 32,
        height: 32,
        alignment: Alignment.center,
        decoration: BoxDecoration(
          color: color.withValues(alpha: 0.08),
          borderRadius: BorderRadius.circular(6),
          border: Border.all(color: color.withValues(alpha: 0.2)),
        ),
        child: Icon(icon, size: 16, color: color),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final reason = '${row['reason'] ?? ''}';
    final isPaid = row['isPaid'] != false;
    final days = row['days'];
    final from = '${row['fromDate'] ?? ''}';
    final to = '${row['toDate'] ?? ''}';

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
              SizedBox(
                width: 100,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(from,
                        style: const TextStyle(
                            fontSize: 11,
                            fontFamily: 'monospace',
                            color: AppPalette.muted)),
                    if (to.isNotEmpty)
                      Text('→ $to',
                          style: const TextStyle(
                              fontSize: 11,
                              fontFamily: 'monospace',
                              color: AppPalette.muted)),
                    if (days != null)
                      Padding(
                        padding: const EdgeInsets.only(top: 2),
                        child: Text('($days أيام)',
                            style: const TextStyle(
                                fontSize: 10, color: AppPalette.muted)),
                      ),
                  ],
                ),
              ),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.end,
                  children: [
                    Text('${row['employeeName'] ?? ''}',
                        style: const TextStyle(
                            fontSize: 14,
                            fontWeight: FontWeight.bold,
                            color: AppPalette.onSurface)),
                    const SizedBox(height: 4),
                    Row(
                      mainAxisAlignment: MainAxisAlignment.end,
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        _chip(statusLabel, statusColor),
                        const SizedBox(width: 4),
                        _chip(
                          '$typeIcon $typeLabel',
                          AppPalette.secondary,
                          bg: AppPalette.tintBlue,
                        ),
                      ],
                    ),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
          Container(
            padding: const EdgeInsets.all(10),
            decoration: BoxDecoration(
              color: AppPalette.surface,
              borderRadius: BorderRadius.circular(8),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.end,
              children: [
                if (reason.isNotEmpty)
                  Text('السبب: $reason',
                      textAlign: TextAlign.right,
                      style: const TextStyle(
                          fontSize: 12, color: AppPalette.onSurface)),
                Padding(
                  padding: const EdgeInsets.only(top: 4),
                  child: Row(
                    mainAxisAlignment: MainAxisAlignment.end,
                    children: [
                      Icon(
                        isPaid
                            ? Icons.check_circle
                            : Icons.remove_circle_outline,
                        size: 14,
                        color:
                            isPaid ? AppPalette.success : AppPalette.warning,
                      ),
                      const SizedBox(width: 4),
                      Text(
                        isPaid ? 'الراتب: مدفوعة' : 'بدون راتب',
                        style: TextStyle(
                            fontSize: 11,
                            color: isPaid
                                ? AppPalette.success
                                : AppPalette.warning),
                      ),
                    ],
                  ),
                ),
                if (canHr) ...[
                  const SizedBox(height: 4),
                  const Text('متبقّى الرصيد: 16 يوم',
                      style: TextStyle(
                          fontSize: 11, color: AppPalette.muted)),
                ],
              ],
            ),
          ),
          const SizedBox(height: 10),
          Row(
            children: [
              if (canHr) ...[
                _smallBtn(
                    Icons.delete_outline, AppPalette.destructive, onDelete),
                const SizedBox(width: 6),
                _smallBtn(Icons.edit_outlined, AppPalette.secondary, onEdit),
              ],
              const Spacer(),
              if (canHr) ...[
                _smallBtn(Icons.access_time, AppPalette.warning, onPostpone),
                const SizedBox(width: 6),
                _smallBtn(Icons.close, AppPalette.destructive, onReject),
                const SizedBox(width: 6),
                _smallBtn(Icons.check, AppPalette.success, onApprove),
              ],
            ],
          ),
        ],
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

// ───────── Holidays accordion (HR can manage seasonal leaves) ─────────
class _HolidaysAccordion extends StatefulWidget {
  const _HolidaysAccordion({required this.repo, required this.canEdit});
  final HrRepository repo;
  final bool canEdit;

  @override
  State<_HolidaysAccordion> createState() => _HolidaysAccordionState();
}

class _HolidaysAccordionState extends State<_HolidaysAccordion> {
  bool _expanded = false;

  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        InkWell(
          onTap: () => setState(() => _expanded = !_expanded),
          child: Row(
            mainAxisAlignment: MainAxisAlignment.end,
            children: [
              const Text('الأعياد والإجازات الرسمية',
                  style: TextStyle(
                      fontSize: 12,
                      fontWeight: FontWeight.w600,
                      color: AppPalette.secondary)),
              const SizedBox(width: 4),
              Icon(_expanded ? Icons.expand_less : Icons.chevron_left,
                  size: 16, color: AppPalette.secondary),
            ],
          ),
        ),
        if (_expanded) ...[
          const SizedBox(height: 8),
          StreamBuilder<List<Map<String, dynamic>>>(
            stream: widget.repo.holidaysStream(),
            builder: (context, snap) {
              if (!snap.hasData) {
                return const Padding(
                  padding: EdgeInsets.all(16),
                  child: CircularProgressIndicator(),
                );
              }
              final list = snap.data!;
              return Column(
                children: [
                  for (final h in list)
                    Padding(
                      padding: const EdgeInsets.only(bottom: 8),
                      child: Container(
                        padding: const EdgeInsets.all(10),
                        decoration: BoxDecoration(
                          color: AppPalette.tintOrange,
                          borderRadius: BorderRadius.circular(10),
                          border: Border.all(
                              color:
                                  AppPalette.warning.withValues(alpha: 0.3)),
                        ),
                        child: Row(
                          children: [
                            if (widget.canEdit)
                              IconButton(
                                onPressed: () => widget.repo
                                    .deleteHoliday('${h['id']}'),
                                icon: const Icon(Icons.delete_outline,
                                    size: 16,
                                    color: AppPalette.destructive),
                                visualDensity: VisualDensity.compact,
                              ),
                            const Spacer(),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.end,
                                children: [
                                  Text('${h['name']}',
                                      style: const TextStyle(
                                          fontSize: 13,
                                          fontWeight: FontWeight.bold)),
                                  const SizedBox(height: 2),
                                  Text(
                                      '${h['fromDate']} → ${h['toDate']} (${h['days']} أيام)',
                                      style: const TextStyle(
                                          fontSize: 11,
                                          color: AppPalette.muted)),
                                ],
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                  if (widget.canEdit)
                    OutlinedButton.icon(
                      onPressed: () => _addHoliday(context),
                      icon: const Icon(Icons.add, size: 14),
                      label: const Text('إضافة عطلة موسمية'),
                    ),
                ],
              );
            },
          ),
        ],
      ],
    );
  }

  Future<void> _addHoliday(BuildContext context) async {
    final name = TextEditingController();
    final from = TextEditingController(
        text: DateFormat('yyyy-MM-dd').format(DateTime.now()));
    final to = TextEditingController(
        text: DateFormat('yyyy-MM-dd').format(DateTime.now()));
    final days = TextEditingController(text: '1');
    final mult = TextEditingController(text: '2.0');

    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('عطلة موسمية / عيد'),
        content: SizedBox(
          width: 360,
          child: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                TextField(
                    controller: name,
                    decoration: const InputDecoration(
                        labelText: 'اسم العطلة (مثل: عيد الفطر)')),
                const SizedBox(height: 8),
                TextField(
                    controller: from,
                    decoration:
                        const InputDecoration(labelText: 'من yyyy-MM-dd')),
                const SizedBox(height: 8),
                TextField(
                    controller: to,
                    decoration:
                        const InputDecoration(labelText: 'إلى yyyy-MM-dd')),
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
    );

    if (ok != true) return;
    await widget.repo.upsertHoliday(
      name: name.text.trim(),
      fromDate: from.text.trim(),
      toDate: to.text.trim(),
      days: int.tryParse(days.text.trim()) ?? 1,
      salaryMultiplier: double.tryParse(mult.text.trim()) ?? 2.0,
    );
  }
}
