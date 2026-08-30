import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/material.dart';
import 'package:hamad_hr_mobile/models/app_user.dart';
import 'package:hamad_hr_mobile/services/hr_repository.dart';
import 'package:hamad_hr_mobile/theme/app_theme.dart';
import 'package:intl/intl.dart';
import 'package:provider/provider.dart';

class AttendancePage extends StatelessWidget {
  const AttendancePage({super.key, required this.profile});

  final UserProfile profile;

  String _todayId() {
    final n = DateTime.now();
    return '${n.year}-${n.month.toString().padLeft(2, '0')}-${n.day.toString().padLeft(2, '0')}';
  }

  String _hm(dynamic v) {
    if (v is Timestamp) {
      return DateFormat('HH:mm').format(v.toDate());
    }
    return '—';
  }

  String _date(dynamic v) {
    if (v is Timestamp) {
      return DateFormat('yyyy-MM-dd').format(v.toDate());
    }
    return '$v';
  }

  bool _canClockOut(Map<String, dynamic> r) {
    if (!profile.isEmployee || profile.employeeId == null) return false;
    if (r['employeeId'] != profile.employeeId) return false;
    if ('${r['date']}' != _todayId()) return false;
    return r['checkOut'] == null;
  }

  Color _tileBg(int i) {
    final tints = [
      AppPalette.tintBlue,
      AppPalette.tintGreen,
      AppPalette.tintOrange,
      AppPalette.tintPurple,
      AppPalette.tintPink,
      AppPalette.tintCyan,
    ];
    return tints[i % tints.length];
  }

  @override
  Widget build(BuildContext context) {
    final repo = context.watch<HrRepository>();
    final empFilter = profile.canManageHr ? null : profile.employeeId;
    final isStaff = profile.canManageHr;

    return Stack(
      fit: StackFit.expand,
      children: [
        StreamBuilder<List<Map<String, dynamic>>>(
          stream: repo.attendanceStream(forEmployeeId: empFilter),
          builder: (context, snap) {
            if (snap.hasError) {
              return Center(child: Text('خطأ: ${snap.error}'));
            }
            if (!snap.hasData) {
              return const Center(child: CircularProgressIndicator());
            }
            final rows = snap.data!;
            final today = _todayId();
            final todayRows = rows.where((r) => '${r['date']}' == today).toList();
            final present = todayRows.where((r) => r['checkIn'] != null).length;
            final late = todayRows
                .where((r) => r['late'] == true || (r['lateMinutes'] ?? 0) > 0)
                .length;
            final absentCount = isStaff ? _absentCount(present) : 0;

            return ListView(
              padding: const EdgeInsets.fromLTRB(16, 16, 16, 96),
              children: [
                if (isStaff) ...[
                  Row(
                    children: [
                      Expanded(
                        child: _StatTile(
                          color: AppPalette.success,
                          bg: AppPalette.tintGreen,
                          icon: Icons.person_outline,
                          label: 'حاضرون',
                          value: '$present',
                        ),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: _StatTile(
                          color: AppPalette.warning,
                          bg: AppPalette.tintOrange,
                          icon: Icons.access_time,
                          label: 'متأخرون',
                          value: '$late',
                        ),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: _StatTile(
                          color: AppPalette.destructive,
                          bg: AppPalette.tintRed,
                          icon: Icons.person_off_outlined,
                          label: 'غائبون',
                          value: '$absentCount',
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 16),
                ],

                if (profile.isEmployee &&
                    (profile.employeeId?.isNotEmpty ?? false))
                  _MyClockCard(
                    profile: profile,
                    todayRows: todayRows
                        .where((r) => r['employeeId'] == profile.employeeId)
                        .toList(),
                    onClockIn: () async {
                      await repo.clockIn(
                        employeeId: profile.employeeId!,
                        employeeName: profile.displayName,
                      );
                      if (context.mounted) {
                        ScaffoldMessenger.of(context).showSnackBar(
                          const SnackBar(
                              content: Text('تم تسجيل الحضور')),
                        );
                      }
                    },
                    onClockOut: (id) async {
                      try {
                        await repo.clockOut(id);
                        if (context.mounted) {
                          ScaffoldMessenger.of(context).showSnackBar(
                            const SnackBar(
                                content: Text('تم تسجيل الانصراف')),
                          );
                        }
                      } catch (e) {
                        if (context.mounted) {
                          ScaffoldMessenger.of(context).showSnackBar(
                            SnackBar(content: Text('$e')),
                          );
                        }
                      }
                    },
                  ),

                Row(
                  mainAxisAlignment: MainAxisAlignment.end,
                  children: const [
                    Icon(Icons.access_time,
                        size: 16, color: AppPalette.muted),
                    SizedBox(width: 6),
                    Text('سجلات الحضور اليومية',
                        style: TextStyle(
                            fontSize: 14,
                            fontWeight: FontWeight.bold,
                            color: AppPalette.onSurface)),
                  ],
                ),
                const SizedBox(height: 12),

                if (rows.isEmpty)
                  _emptyState()
                else
                  ...List.generate(rows.length, (i) {
                    final r = rows[i];
                    final id = '${r['id'] ?? ''}';
                    final canOut = _canClockOut(r);
                    final lateFlag = (r['late'] == true) ||
                        ((r['lateMinutes'] ?? 0) > 0);
                    final absentFlag = r['absent'] == true;
                    return Padding(
                      padding: const EdgeInsets.only(bottom: 10),
                      child: _AttendanceCard(
                        bg: _tileBg(i),
                        name: '${r['employeeName'] ?? ''}',
                        dept: '${r['department'] ?? ''}',
                        date: _date(r['date'] ?? r['checkIn']),
                        checkIn: _hm(r['checkIn']),
                        checkOut: _hm(r['checkOut']),
                        location: '${r['locationName'] ?? r['location'] ?? ''}',
                        late: lateFlag,
                        absent: absentFlag,
                        canEdit: profile.canManageHr,
                        onDelete: profile.canManageHr
                            ? () async {
                                await FirebaseFirestore.instance
                                    .collection('attendance_records')
                                    .doc(id)
                                    .delete();
                              }
                            : null,
                        onEdit: profile.canManageHr
                            ? () => _editRecord(context, repo, r)
                            : null,
                        canClockOut: canOut,
                        onClockOut: canOut
                            ? () async {
                                try {
                                  await repo.clockOut(id);
                                } catch (_) {}
                              }
                            : null,
                      ),
                    );
                  }),

                if (isStaff) ...[
                  const SizedBox(height: 24),
                  _PerformanceSummary(profile: profile),
                ],
              ],
            );
          },
        ),
        if (profile.canManageHr)
          Positioned.directional(
            textDirection: Directionality.of(context),
            bottom: 16,
            start: 16,
            child: FloatingActionButton(
              onPressed: () => _addManual(context, repo),
              child: const Icon(Icons.add),
            ),
          ),
      ],
    );
  }

  int _absentCount(int present) {
    return 0;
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
      child: const Text('لا سجلات حضور بعد',
          style: TextStyle(color: AppPalette.muted)),
    );
  }

  Future<void> _addManual(BuildContext context, HrRepository repo) async {
    final emps = await repo.employeesStream().first;
    if (!context.mounted) return;
    String? empId;
    String empName = '';
    final DateTime checkIn = DateTime.now();
    final dateCtl = TextEditingController(
        text: DateFormat('yyyy-MM-dd').format(DateTime.now()));

    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('إضافة سجل حضور'),
        content: SizedBox(
          width: 360,
          child: SingleChildScrollView(
            child: StatefulBuilder(
              builder: (ctx, setSt) => Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  DropdownButtonFormField<String>(
                    initialValue: empId,
                    items: [
                      for (final e in emps)
                        DropdownMenuItem(
                          value: e.id,
                          child: Text(e.name),
                        ),
                    ],
                    onChanged: (v) => setSt(() {
                      empId = v;
                      empName = emps.firstWhere((e) => e.id == v).name;
                    }),
                    decoration:
                        const InputDecoration(labelText: 'الموظف *'),
                  ),
                  const SizedBox(height: 8),
                  TextField(
                    controller: dateCtl,
                    decoration:
                        const InputDecoration(labelText: 'التاريخ'),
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

    if (ok != true || empId == null || !context.mounted) return;
    final dateStr = dateCtl.text.trim();
    await repo.addManualAttendance(
      employeeId: empId!,
      employeeName: empName,
      date: dateStr,
      checkIn: Timestamp.fromDate(checkIn),
    );
  }

  Future<void> _editRecord(
      BuildContext context, HrRepository repo, Map<String, dynamic> r) async {
    // simple edit: allow updating checkIn/checkOut times
    final id = '${r['id']}';
    final inCtl = TextEditingController(text: _hm(r['checkIn']));
    final outCtl = TextEditingController(text: _hm(r['checkOut']));
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('تعديل السجل'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextField(
                controller: inCtl,
                decoration:
                    const InputDecoration(labelText: 'وقت الدخول HH:mm')),
            const SizedBox(height: 8),
            TextField(
                controller: outCtl,
                decoration: const InputDecoration(
                    labelText: 'وقت الخروج HH:mm')),
          ],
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
    if (ok != true || !context.mounted) return;
    final date = '${r['date']}';
    final parts = date.split('-').map(int.tryParse).toList();
    final y = parts[0] ?? DateTime.now().year;
    final m = parts[1] ?? 1;
    final d = parts[2] ?? 1;
    DateTime? parseHm(String s) {
      final p = s.split(':');
      if (p.length != 2) return null;
      final hh = int.tryParse(p[0]);
      final mm = int.tryParse(p[1]);
      if (hh == null || mm == null) return null;
      return DateTime(y, m, d, hh, mm);
    }

    final ci = parseHm(inCtl.text.trim());
    final co = parseHm(outCtl.text.trim());
    final upd = <String, dynamic>{};
    if (ci != null) upd['checkIn'] = Timestamp.fromDate(ci);
    if (co != null) upd['checkOut'] = Timestamp.fromDate(co);
    if (upd.isNotEmpty) {
      await FirebaseFirestore.instance
          .collection('attendance_records')
          .doc(id)
          .update(upd);
    }
  }
}

// ─────────── Stat tile ───────────
class _StatTile extends StatelessWidget {
  const _StatTile({
    required this.color,
    required this.bg,
    required this.icon,
    required this.label,
    required this.value,
  });
  final Color color;
  final Color bg;
  final IconData icon;
  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: AppPalette.border),
      ),
      child: Row(
        children: [
          Container(
            width: 36,
            height: 36,
            alignment: Alignment.center,
            decoration: BoxDecoration(color: bg, shape: BoxShape.circle),
            child: Icon(icon, color: color, size: 18),
          ),
          const Spacer(),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.end,
              children: [
                Text(value,
                    style: const TextStyle(
                        fontSize: 20,
                        fontWeight: FontWeight.bold,
                        color: AppPalette.onSurface)),
                const SizedBox(height: 2),
                Text(label,
                    style:
                        const TextStyle(fontSize: 11, color: AppPalette.muted)),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

// ─────────── Attendance Card ───────────
class _AttendanceCard extends StatelessWidget {
  const _AttendanceCard({
    required this.bg,
    required this.name,
    required this.dept,
    required this.date,
    required this.checkIn,
    required this.checkOut,
    required this.location,
    required this.late,
    required this.absent,
    required this.canEdit,
    this.onEdit,
    this.onDelete,
    this.canClockOut = false,
    this.onClockOut,
  });
  final Color bg;
  final String name;
  final String dept;
  final String date;
  final String checkIn;
  final String checkOut;
  final String location;
  final bool late;
  final bool absent;
  final bool canEdit;
  final VoidCallback? onEdit;
  final VoidCallback? onDelete;
  final bool canClockOut;
  final VoidCallback? onClockOut;

  Widget _chip(String text, Color color, Color bgc) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
      decoration: BoxDecoration(
        color: bgc,
        borderRadius: BorderRadius.circular(20),
      ),
      child: Text(text,
          style: TextStyle(
              fontSize: 10, color: color, fontWeight: FontWeight.w600)),
    );
  }

  Widget _timeChip(String label) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(6),
        border: Border.all(color: AppPalette.border),
      ),
      child: Text(label,
          style: const TextStyle(
              fontSize: 11,
              fontFamily: 'monospace',
              color: AppPalette.onSurface)),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Container(
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: AppPalette.border),
      ),
      padding: const EdgeInsets.all(14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              if (canEdit) ...[
                IconButton(
                  onPressed: onDelete,
                  icon: const Icon(Icons.delete_outline,
                      size: 18, color: AppPalette.destructive),
                  visualDensity: VisualDensity.compact,
                ),
                IconButton(
                  onPressed: onEdit,
                  icon: const Icon(Icons.edit_outlined, size: 18),
                  visualDensity: VisualDensity.compact,
                ),
              ],
              if (canClockOut)
                TextButton(
                    onPressed: onClockOut,
                    child: const Text('انصراف الآن')),
              const Spacer(),
              if (late) _chip('متأخر', Colors.white, AppPalette.warning),
              if (absent) ...[
                const SizedBox(width: 4),
                _chip('غائب', Colors.white, AppPalette.destructive),
              ],
              if (!late && !absent)
                _chip('حاضر', Colors.white, AppPalette.success),
              const SizedBox(width: 8),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.end,
                  children: [
                    Text(name,
                        style: const TextStyle(
                            fontSize: 14,
                            fontWeight: FontWeight.bold,
                            color: AppPalette.onSurface)),
                    if (dept.isNotEmpty)
                      Padding(
                        padding: const EdgeInsets.only(top: 2),
                        child: Text(dept,
                            style: const TextStyle(
                                fontSize: 11, color: AppPalette.muted)),
                      ),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
          Row(
            mainAxisAlignment: MainAxisAlignment.end,
            children: [
              _timeChip(checkOut),
              const SizedBox(width: 6),
              const Icon(Icons.logout, size: 12, color: AppPalette.muted),
              const SizedBox(width: 12),
              _timeChip(checkIn),
              const SizedBox(width: 6),
              const Icon(Icons.login, size: 12, color: AppPalette.muted),
              const SizedBox(width: 12),
              _timeChip(date),
              const SizedBox(width: 6),
              const Icon(Icons.calendar_today,
                  size: 12, color: AppPalette.muted),
            ],
          ),
          if (location.isNotEmpty) ...[
            const SizedBox(height: 6),
            Row(
              mainAxisAlignment: MainAxisAlignment.end,
              children: [
                Text(location,
                    style: const TextStyle(
                        fontSize: 11, color: AppPalette.muted)),
                const SizedBox(width: 4),
                const Icon(Icons.location_on_outlined,
                    size: 12, color: AppPalette.muted),
              ],
            ),
          ],
        ],
      ),
    );
  }
}

// ─────────── My Clock card (employee) ───────────
class _MyClockCard extends StatelessWidget {
  const _MyClockCard({
    required this.profile,
    required this.todayRows,
    required this.onClockIn,
    required this.onClockOut,
  });
  final UserProfile profile;
  final List<Map<String, dynamic>> todayRows;
  final VoidCallback onClockIn;
  final void Function(String id) onClockOut;

  @override
  Widget build(BuildContext context) {
    final hasIn = todayRows.any((r) => r['checkIn'] != null);
    final hasOut = todayRows.any((r) => r['checkOut'] != null);
    final today = todayRows.isEmpty ? null : todayRows.first;
    final id = '${today?['id'] ?? ''}';

    String fmt(dynamic v) {
      if (v is Timestamp) return DateFormat('HH:mm').format(v.toDate());
      return '—';
    }

    return Container(
      margin: const EdgeInsets.only(bottom: 16),
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        gradient: LinearGradient(
          colors: [AppPalette.primary, AppPalette.secondary],
          begin: Alignment.topRight,
          end: Alignment.bottomLeft,
        ),
        borderRadius: BorderRadius.circular(12),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text('الحضور والانصراف اليوم',
              textAlign: TextAlign.right,
              style: TextStyle(
                  color: Colors.white.withValues(alpha: 0.95),
                  fontWeight: FontWeight.bold)),
          const SizedBox(height: 4),
          Text(DateFormat('EEEE, dd/MM/yyyy').format(DateTime.now()),
              textAlign: TextAlign.right,
              style: const TextStyle(color: Colors.white70, fontSize: 11)),
          const SizedBox(height: 14),
          Row(
            children: [
              Expanded(
                child: FilledButton.icon(
                  onPressed: hasIn ? null : onClockIn,
                  icon: const Icon(Icons.login),
                  label: Text(hasIn
                      ? 'تم الحضور: ${fmt(today?['checkIn'])}'
                      : 'تسجيل حضور الآن'),
                  style: FilledButton.styleFrom(
                    backgroundColor: Colors.white,
                    foregroundColor: AppPalette.primary,
                  ),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: FilledButton.icon(
                  onPressed: (hasIn && !hasOut && id.isNotEmpty)
                      ? () => onClockOut(id)
                      : null,
                  icon: const Icon(Icons.logout),
                  label: Text(hasOut
                      ? 'انصراف: ${fmt(today?['checkOut'])}'
                      : 'تسجيل انصراف الآن'),
                  style: FilledButton.styleFrom(
                    backgroundColor: AppPalette.destructive,
                    foregroundColor: Colors.white,
                  ),
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

// ─────────── Performance summary (placeholder) ───────────
class _PerformanceSummary extends StatelessWidget {
  const _PerformanceSummary({required this.profile});
  final UserProfile profile;

  @override
  Widget build(BuildContext context) {
    final month = DateFormat('yyyy-MM').format(DateTime.now());
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: AppPalette.border),
      ),
      child: StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
        stream: FirebaseFirestore.instance
            .collection('performance_adjustments')
            .where('month', isEqualTo: month)
            .snapshots(),
        builder: (context, snap) {
          final docs = snap.data?.docs ?? const [];
          final byEmp = <String, Map<String, dynamic>>{};
          for (final d in docs) {
            final m = d.data();
            final empId = '${m['employeeId'] ?? ''}';
            if (empId.isEmpty) continue;
            byEmp.putIfAbsent(empId, () => {
                  'employeeName': '${m['employeeName'] ?? ''}',
                  'incentives': 0.0,
                  'penalties': 0.0,
                });
            final amount = (m['amount'] as num?)?.toDouble() ?? 0;
            if ('${m['type']}' == 'penalty') {
              byEmp[empId]!['penalties'] =
                  (byEmp[empId]!['penalties'] as double) + amount;
            } else {
              byEmp[empId]!['incentives'] =
                  (byEmp[empId]!['incentives'] as double) + amount;
            }
          }

          final entries = byEmp.entries.toList()
            ..sort((a, b) => '${a.value['employeeName']}'
                .compareTo('${b.value['employeeName']}'));

          return Column(
            crossAxisAlignment: CrossAxisAlignment.end,
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  if (profile.canManageHr)
                    OutlinedButton.icon(
                      onPressed: () => _openAdjustmentDialog(context, month),
                      icon: const Icon(Icons.add, size: 14),
                      label: const Text('جزاء/حافز'),
                    ),
                  const Text(
                    'ملخص الأداء',
                    style: TextStyle(
                      fontSize: 14,
                      fontWeight: FontWeight.bold,
                      color: AppPalette.onSurface,
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 6),
              Text(
                'تقرير $month — حوافز وجزاءات يومية أو إجمالية حسب أداء الموظف.',
                style: const TextStyle(fontSize: 12, color: AppPalette.muted),
                textAlign: TextAlign.right,
              ),
              const SizedBox(height: 10),
              if (entries.isEmpty)
                const Text(
                  'لا يوجد جزاءات/حوافز مضافة لهذا الشهر.',
                  style: TextStyle(fontSize: 12, color: AppPalette.muted),
                )
              else
                ...entries.map((e) {
                  final incentives = e.value['incentives'] as double;
                  final penalties = e.value['penalties'] as double;
                  final net = incentives - penalties;
                  return Container(
                    margin: const EdgeInsets.only(bottom: 8),
                    padding: const EdgeInsets.all(10),
                    decoration: BoxDecoration(
                      color: AppPalette.surface,
                      borderRadius: BorderRadius.circular(10),
                      border: Border.all(color: AppPalette.borderSoft),
                    ),
                    child: Row(
                      children: [
                        Container(
                          padding: const EdgeInsets.symmetric(
                              horizontal: 8, vertical: 2),
                          decoration: BoxDecoration(
                            color: net >= 0
                                ? AppPalette.tintGreen
                                : AppPalette.tintRed,
                            borderRadius: BorderRadius.circular(16),
                          ),
                          child: Text(
                            'صافي: ${net.toStringAsFixed(0)}',
                            style: TextStyle(
                              fontSize: 10,
                              color: net >= 0
                                  ? AppPalette.success
                                  : AppPalette.destructive,
                              fontWeight: FontWeight.w600,
                            ),
                          ),
                        ),
                        const Spacer(),
                        Column(
                          crossAxisAlignment: CrossAxisAlignment.end,
                          children: [
                            Text(
                              '${e.value['employeeName'] ?? e.key}',
                              style: const TextStyle(
                                  fontSize: 13, fontWeight: FontWeight.w700),
                            ),
                            const SizedBox(height: 2),
                            Text(
                              'حوافز: ${incentives.toStringAsFixed(0)}  |  جزاءات: ${penalties.toStringAsFixed(0)}',
                              style: const TextStyle(
                                  fontSize: 11, color: AppPalette.muted),
                            ),
                          ],
                        ),
                      ],
                    ),
                  );
                }),
            ],
          );
        },
      ),
    );
  }

  Future<void> _openAdjustmentDialog(BuildContext context, String month) async {
    final repo = context.read<HrRepository>();
    final emps = await repo.employeesStream().first;
    if (!context.mounted) return;
    String? empId;
    String empName = '';
    String type = 'incentive';
    String mode = 'daily';
    final amount = TextEditingController();
    final note = TextEditingController();
    final date = TextEditingController(
      text: DateFormat('yyyy-MM-dd').format(DateTime.now()),
    );

    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setSt) => AlertDialog(
          title: const Text('إضافة جزاء / حافز'),
          content: SizedBox(
            width: 380,
            child: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  DropdownButtonFormField<String>(
                    initialValue: empId,
                    items: [
                      for (final e in emps)
                        DropdownMenuItem(
                          value: e.id,
                          child: Text(e.name),
                        ),
                    ],
                    onChanged: (v) => setSt(() {
                      empId = v;
                      empName = emps.firstWhere((e) => e.id == v).name;
                    }),
                    decoration: const InputDecoration(labelText: 'الموظف *'),
                  ),
                  const SizedBox(height: 8),
                  DropdownButtonFormField<String>(
                    initialValue: type,
                    items: const [
                      DropdownMenuItem(
                          value: 'incentive', child: Text('حافز')),
                      DropdownMenuItem(
                          value: 'penalty', child: Text('جزاء')),
                    ],
                    onChanged: (v) => setSt(() => type = v ?? 'incentive'),
                    decoration: const InputDecoration(labelText: 'النوع'),
                  ),
                  const SizedBox(height: 8),
                  DropdownButtonFormField<String>(
                    initialValue: mode,
                    items: const [
                      DropdownMenuItem(value: 'daily', child: Text('يومي')),
                      DropdownMenuItem(value: 'total', child: Text('إجمالي')),
                    ],
                    onChanged: (v) => setSt(() => mode = v ?? 'daily'),
                    decoration: const InputDecoration(labelText: 'نمط التسجيل'),
                  ),
                  const SizedBox(height: 8),
                  TextField(
                    controller: amount,
                    keyboardType: TextInputType.number,
                    decoration: const InputDecoration(labelText: 'القيمة'),
                  ),
                  const SizedBox(height: 8),
                  TextField(
                    controller: date,
                    readOnly: true,
                    decoration: const InputDecoration(
                      labelText: 'التاريخ',
                      suffixIcon: Icon(Icons.calendar_today_outlined),
                    ),
                    onTap: () async {
                      final picked = await showDatePicker(
                        context: context,
                        initialDate: DateTime.now(),
                        firstDate: DateTime(2020),
                        lastDate: DateTime(2100),
                      );
                      if (picked != null) {
                        date.text = DateFormat('yyyy-MM-dd').format(picked);
                      }
                    },
                  ),
                  const SizedBox(height: 8),
                  TextField(
                    controller: note,
                    maxLines: 2,
                    decoration: const InputDecoration(labelText: 'ملاحظات'),
                  ),
                ],
              ),
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(ctx, false),
              child: const Text('إلغاء'),
            ),
            FilledButton(
              onPressed: () => Navigator.pop(ctx, true),
              child: const Text('حفظ'),
            ),
          ],
        ),
      ),
    );

    if (ok != true || empId == null || amount.text.trim().isEmpty) return;
    await FirebaseFirestore.instance.collection('performance_adjustments').add({
      'employeeId': empId,
      'employeeName': empName,
      'type': type,
      'mode': mode,
      'amount': double.tryParse(amount.text.trim()) ?? 0,
      'date': date.text.trim(),
      'month': month,
      'note': note.text.trim(),
      'createdAt': FieldValue.serverTimestamp(),
    });
  }
}
