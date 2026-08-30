import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/material.dart';
import 'package:hamad_hr_mobile/models/app_user.dart';
import 'package:hamad_hr_mobile/services/hr_repository.dart';
import 'package:hamad_hr_mobile/theme/app_theme.dart';
import 'package:intl/intl.dart';
import 'package:provider/provider.dart';

class DashboardPage extends StatelessWidget {
  const DashboardPage({super.key, required this.profile});

  final UserProfile profile;

  String get _todayLabel {
    final now = DateTime.now();
    try {
      return DateFormat('EEEE، d MMMM y', 'ar').format(now);
    } catch (_) {
      return DateFormat('yyyy-MM-dd').format(now);
    }
  }

  @override
  Widget build(BuildContext context) {
    final repo = context.watch<HrRepository>();
    final me = profile.employeeId;
    final isStaff = profile.canManageHr;

    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 16, 16, 32),
      children: [
        _greeting(),
        const SizedBox(height: 16),
        _StatsGrid(profile: profile, me: me),
        const SizedBox(height: 16),
        if (isStaff) ...[
          _RecentActivitiesCard(),
          const SizedBox(height: 16),
          _UpcomingLeavesCard(repo: repo),
          const SizedBox(height: 16),
          _LateTasksCard(repo: repo),
        ] else ...[
          _MyAttendanceTodayCard(repo: repo, employeeId: me),
          const SizedBox(height: 16),
          _LateTasksCard(repo: repo, employeeId: me, mineOnly: true),
        ],
        const SizedBox(height: 12),
        if (profile.isEmployee &&
            (profile.employeeId == null || profile.employeeId!.isEmpty))
          Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              color: AppPalette.warningBg,
              borderRadius: BorderRadius.circular(8),
              border: Border.all(
                  color: AppPalette.warning.withValues(alpha: 0.3)),
            ),
            child: const Row(
              children: [
                Icon(Icons.warning_amber_rounded, color: AppPalette.warning),
                SizedBox(width: 8),
                Expanded(
                  child: Text(
                    'لم يُربط حسابك بسجل موظف بعد. تواصل مع المدير لإكمال البيانات.',
                    style: TextStyle(color: AppPalette.warning),
                  ),
                ),
              ],
            ),
          ),
      ],
    );
  }

  Widget _greeting() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          'مرحباً ${profile.displayName}',
          style: const TextStyle(
            color: AppPalette.onSurface,
            fontSize: 22,
            fontWeight: FontWeight.bold,
          ),
        ),
        const SizedBox(height: 4),
        Text(
          _todayLabel,
          style: const TextStyle(color: AppPalette.muted, fontSize: 13),
        ),
      ],
    );
  }
}

// ─────────────────────── Stats grid 2x2 ───────────────────────

class _StatsGrid extends StatelessWidget {
  const _StatsGrid({required this.profile, required this.me});
  final UserProfile profile;
  final String? me;

  @override
  Widget build(BuildContext context) {
    return GridView(
      shrinkWrap: true,
      physics: const NeverScrollableScrollPhysics(),
      gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
        crossAxisCount: 2,
        mainAxisSpacing: 12,
        crossAxisSpacing: 12,
        childAspectRatio: 1.6,
      ),
      children: [
        _statAttendance(),
        _statEmployees(),
        _statTasks(),
        _statLeaves(),
      ],
    );
  }

  Widget _statAttendance() {
    final today = DateFormat('yyyy-MM-dd').format(DateTime.now());
    final stream = profile.canManageHr
        ? FirebaseFirestore.instance
            .collection('attendance_records')
            .where('date', isEqualTo: today)
            .snapshots()
        : (me == null
            ? null
            : FirebaseFirestore.instance
                .collection('attendance_records')
                .where('employeeId', isEqualTo: me)
                .where('date', isEqualTo: today)
                .snapshots());
    return _StatCardStream(
      stream: stream,
      title: profile.canManageHr ? 'حاضرون اليوم' : 'حضوري اليوم',
      icon: Icons.person_outlined,
      iconColor: AppPalette.success,
      iconBg: AppPalette.tintGreen,
    );
  }

  Widget _statEmployees() {
    return _StatCardStream(
      stream: FirebaseFirestore.instance.collection('employees').snapshots(),
      title: 'الموظفون النشطون',
      icon: Icons.groups_2_outlined,
      iconColor: AppPalette.primary,
      iconBg: AppPalette.tintBlue,
    );
  }

  Widget _statTasks() {
    final stream = profile.canManageHr
        ? FirebaseFirestore.instance
            .collection('tasks')
            .where('status', isEqualTo: 'open')
            .snapshots()
        : (me == null
            ? null
            : FirebaseFirestore.instance
                .collection('tasks')
                .where('assignedToEmployeeId', isEqualTo: me)
                .where('status', isEqualTo: 'open')
                .snapshots());
    return _StatCardStream(
      stream: stream,
      title: profile.canManageHr ? 'مهام مفتوحة' : 'مهامي المفتوحة',
      icon: Icons.assignment_outlined,
      iconColor: AppPalette.purple,
      iconBg: AppPalette.tintPurple,
    );
  }

  Widget _statLeaves() {
    final stream = profile.canManageHr
        ? FirebaseFirestore.instance
            .collection('leave_requests')
            .where('status', isEqualTo: 'pending')
            .snapshots()
        : (me == null
            ? null
            : FirebaseFirestore.instance
                .collection('leave_requests')
                .where('employeeId', isEqualTo: me)
                .snapshots());
    return _StatCardStream(
      stream: stream,
      title: profile.canManageHr ? 'إجازات معلّقة' : 'إجازاتي',
      icon: Icons.calendar_today_outlined,
      iconColor: AppPalette.warning,
      iconBg: AppPalette.tintOrange,
    );
  }
}

class _StatCardStream extends StatelessWidget {
  const _StatCardStream({
    required this.stream,
    required this.title,
    required this.icon,
    required this.iconColor,
    required this.iconBg,
  });

  final Stream<QuerySnapshot<Map<String, dynamic>>>? stream;
  final String title;
  final IconData icon;
  final Color iconColor;
  final Color iconBg;

  @override
  Widget build(BuildContext context) {
    return StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
      stream: stream,
      builder: (context, snap) {
        final count = snap.data?.docs.length ?? 0;
        return Container(
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(
            color: Colors.white,
            borderRadius: BorderRadius.circular(12),
            border: Border.all(color: AppPalette.border),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                children: [
                  Expanded(
                    child: Text(
                      title,
                      style: const TextStyle(
                          color: AppPalette.muted,
                          fontSize: 12,
                          fontWeight: FontWeight.w500),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                    ),
                  ),
                  Container(
                    width: 36,
                    height: 36,
                    alignment: Alignment.center,
                    decoration: BoxDecoration(
                      color: iconBg,
                      shape: BoxShape.circle,
                    ),
                    child: Icon(icon, color: iconColor, size: 18),
                  ),
                ],
              ),
              const Spacer(),
              Align(
                alignment: AlignmentDirectional.centerEnd,
                child: Text(
                  '$count',
                  style: const TextStyle(
                    color: AppPalette.onSurface,
                    fontSize: 28,
                    fontWeight: FontWeight.bold,
                  ),
                ),
              ),
            ],
          ),
        );
      },
    );
  }
}

// ─────────────────────── آخر النشاطات ───────────────────────

class _RecentActivitiesCard extends StatelessWidget {
  @override
  Widget build(BuildContext context) {
    return _CardShell(
      icon: Icons.trending_up_outlined,
      iconColor: AppPalette.primary,
      title: 'آخر النشاطات',
      child: StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
        stream: FirebaseFirestore.instance
            .collection('activities')
            .orderBy('createdAt', descending: true)
            .limit(8)
            .snapshots(),
        builder: (context, snap) {
          if (snap.connectionState == ConnectionState.waiting) {
            return const Padding(
              padding: EdgeInsets.all(20),
              child: Center(child: CircularProgressIndicator()),
            );
          }
          final docs = snap.data?.docs ?? const [];
          if (docs.isEmpty) {
            return _activitiesEmpty();
          }
          return Column(
            children: docs
                .map((d) => _activityItem(d.data()))
                .toList(growable: false),
          );
        },
      ),
    );
  }

  Widget _activitiesEmpty() {
    final fallback = [
      _Activity('تم إضافة موظف جديد: أحمد محمود', 'منذ 5 دقائق',
          AppPalette.primary),
      _Activity(
          'تم الموافقة على إجازة: سارة أحمد', 'منذ 15 دقيقة', AppPalette.success),
      _Activity('تم تحديث بيانات القسم: المبيعات', 'منذ 30 دقيقة',
          AppPalette.info),
      _Activity('تم تسجيل حضور: محمد علي', 'منذ ساعة', AppPalette.warning),
    ];
    return Column(
      children: fallback
          .map((a) => Padding(
                padding: const EdgeInsets.fromLTRB(16, 8, 16, 8),
                child: Row(
                  children: [
                    Container(
                      width: 8,
                      height: 8,
                      margin: const EdgeInsetsDirectional.only(end: 12),
                      decoration:
                          BoxDecoration(color: a.color, shape: BoxShape.circle),
                    ),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(a.text,
                              style: const TextStyle(
                                  fontSize: 13,
                                  color: AppPalette.onSurface)),
                          Padding(
                            padding: const EdgeInsets.only(top: 2),
                            child: Row(
                              children: [
                                const Icon(Icons.access_time,
                                    size: 12, color: AppPalette.muted),
                                const SizedBox(width: 4),
                                Text(a.time,
                                    style: const TextStyle(
                                        color: AppPalette.muted, fontSize: 11)),
                              ],
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              ))
          .toList(),
    );
  }

  Widget _activityItem(Map<String, dynamic> data) {
    final ts = data['createdAt'];
    String when = '';
    if (ts is Timestamp) {
      final diff = DateTime.now().difference(ts.toDate());
      if (diff.inMinutes < 1) {
        when = 'الآن';
      } else if (diff.inHours < 1) {
        when = 'منذ ${diff.inMinutes} دقيقة';
      } else if (diff.inDays < 1) {
        when = 'منذ ${diff.inHours} ساعة';
      } else {
        when = 'منذ ${diff.inDays} يوم';
      }
    }
    final type = '${data['type'] ?? ''}';
    Color color;
    switch (type) {
      case 'leave':
        color = AppPalette.success;
        break;
      case 'attendance':
        color = AppPalette.warning;
        break;
      case 'employee':
        color = AppPalette.primary;
        break;
      case 'department':
        color = AppPalette.info;
        break;
      default:
        color = AppPalette.muted;
    }
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 8, 16, 8),
      child: Row(
        children: [
          Container(
            width: 8,
            height: 8,
            margin: const EdgeInsetsDirectional.only(end: 12),
            decoration:
                BoxDecoration(color: color, shape: BoxShape.circle),
          ),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('${data['title'] ?? ''}',
                    style: const TextStyle(
                        fontSize: 13, color: AppPalette.onSurface)),
                if (when.isNotEmpty)
                  Padding(
                    padding: const EdgeInsets.only(top: 2),
                    child: Row(
                      children: [
                        const Icon(Icons.access_time,
                            size: 12, color: AppPalette.muted),
                        const SizedBox(width: 4),
                        Text(when,
                            style: const TextStyle(
                                color: AppPalette.muted, fontSize: 11)),
                      ],
                    ),
                  ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _Activity {
  _Activity(this.text, this.time, this.color);
  final String text;
  final String time;
  final Color color;
}

// ─────────────────────── Card shell ───────────────────────

class _CardShell extends StatelessWidget {
  const _CardShell({
    required this.icon,
    required this.iconColor,
    required this.title,
    required this.child,
  });
  final IconData icon;
  final Color iconColor;
  final String title;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    return Container(
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: AppPalette.border),
      ),
      clipBehavior: Clip.antiAlias,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 16, 16, 8),
            child: Row(
              children: [
                Icon(icon, size: 18, color: iconColor),
                const SizedBox(width: 8),
                Text(
                  title,
                  style: const TextStyle(
                      fontWeight: FontWeight.bold,
                      fontSize: 14,
                      color: AppPalette.onSurface),
                ),
              ],
            ),
          ),
          const SizedBox(height: 4),
          child,
          const SizedBox(height: 12),
        ],
      ),
    );
  }
}

// ─────────────────────── Upcoming leaves ───────────────────────

class _UpcomingLeavesCard extends StatelessWidget {
  const _UpcomingLeavesCard({required this.repo});
  final HrRepository repo;

  String _arType(String t) {
    switch (t) {
      case 'sick':
        return 'مرضية';
      case 'emergency':
        return 'طارئة';
      case 'annual':
        return 'سنوية';
      default:
        return t.isEmpty ? 'سنوية' : t;
    }
  }

  @override
  Widget build(BuildContext context) {
    return _CardShell(
      icon: Icons.calendar_today_outlined,
      iconColor: AppPalette.warning,
      title: 'الإجازات القادمة',
      child: StreamBuilder<List<Map<String, dynamic>>>(
        stream: repo.leavesStream(),
        builder: (context, snap) {
          if (!snap.hasData) {
            return const Padding(
              padding: EdgeInsets.all(20),
              child: Center(child: CircularProgressIndicator()),
            );
          }
          final list = snap.data!
              .where((m) => '${m['status']}' != 'rejected')
              .take(5)
              .toList();
          if (list.isEmpty) {
            return const Padding(
              padding: EdgeInsets.all(20),
              child: Center(
                child: Text('لا إجازات حالياً.',
                    style: TextStyle(color: AppPalette.muted)),
              ),
            );
          }
          return Column(
            children: list.asMap().entries.map((entry) {
              final i = entry.key;
              final leave = entry.value;
              final color =
                  AppPalette.avatarPalette[i % AppPalette.avatarPalette.length];
              final name = '${leave['employeeName'] ?? '؟'}';
              final initial = name.isNotEmpty ? name[0] : '؟';
              return Padding(
                padding: const EdgeInsets.fromLTRB(12, 6, 12, 0),
                child: Container(
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(
                    color: AppPalette.surface,
                    borderRadius: BorderRadius.circular(8),
                  ),
                  child: Row(
                    children: [
                      CircleAvatar(
                        radius: 18,
                        backgroundColor: color,
                        child: Text(initial,
                            style: const TextStyle(
                                color: Colors.white,
                                fontWeight: FontWeight.bold)),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(name,
                                style: const TextStyle(
                                    fontWeight: FontWeight.w600, fontSize: 13)),
                            const SizedBox(height: 2),
                            Text(_arType('${leave['type'] ?? ''}'),
                                style: const TextStyle(
                                    color: AppPalette.muted, fontSize: 11)),
                          ],
                        ),
                      ),
                      Column(
                        crossAxisAlignment: CrossAxisAlignment.end,
                        children: [
                          Text(
                            '${leave['fromDate'] ?? ''}${leave['fromDate'] == leave['toDate'] ? '' : ' - ${leave['toDate'] ?? ''}'}',
                            style: const TextStyle(
                                fontSize: 11, fontFamily: 'monospace'),
                          ),
                          if ('${leave['days'] ?? ''}'.isNotEmpty)
                            Padding(
                              padding: const EdgeInsets.only(top: 2),
                              child: Text(
                                '${leave['days']} أيام',
                                style: const TextStyle(
                                    fontSize: 11,
                                    fontFamily: 'monospace',
                                    color: AppPalette.muted),
                              ),
                            ),
                        ],
                      ),
                    ],
                  ),
                ),
              );
            }).toList(),
          );
        },
      ),
    );
  }
}

// ─────────────────────── Late tasks ───────────────────────

class _LateTasksCard extends StatelessWidget {
  const _LateTasksCard({
    required this.repo,
    this.employeeId,
    this.mineOnly = false,
  });

  final HrRepository repo;
  final String? employeeId;
  final bool mineOnly;

  @override
  Widget build(BuildContext context) {
    return _CardShell(
      icon: Icons.assignment_late_outlined,
      iconColor: AppPalette.destructive,
      title: mineOnly ? 'مهامي المتأخرة' : 'المهام المتأخرة',
      child: StreamBuilder<List<Map<String, dynamic>>>(
        stream: repo.tasksStream(forEmployeeId: mineOnly ? employeeId : null),
        builder: (context, snap) {
          if (!snap.hasData) {
            return const Padding(
              padding: EdgeInsets.all(20),
              child: Center(child: CircularProgressIndicator()),
            );
          }
          final today = DateTime.now();
          final list = snap.data!
              .where((t) {
                final due = '${t['dueDate'] ?? ''}';
                if (due.isEmpty) return false;
                final dt = DateTime.tryParse(due);
                if (dt == null) return false;
                final status = '${t['status'] ?? ''}';
                return dt.isBefore(today) && status != 'completed';
              })
              .take(5)
              .toList();
          if (list.isEmpty) {
            return const Padding(
              padding: EdgeInsets.all(20),
              child: Center(
                child: Text('لا مهام متأخرة 🎉',
                    style: TextStyle(color: AppPalette.muted)),
              ),
            );
          }
          return Column(
            children: list.map((t) {
              final due = '${t['dueDate'] ?? ''}';
              final dt = DateTime.tryParse(due);
              final daysLate = dt == null
                  ? 0
                  : DateTime.now().difference(dt).inDays;
              return Padding(
                padding: const EdgeInsets.fromLTRB(12, 6, 12, 0),
                child: Container(
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(
                    color: AppPalette.surface,
                    borderRadius: BorderRadius.circular(8),
                  ),
                  child: Row(
                    children: [
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text('${t['title'] ?? ''}',
                                style: const TextStyle(
                                    fontWeight: FontWeight.w600,
                                    fontSize: 13)),
                            const SizedBox(height: 2),
                            Text(
                              'المسؤول: ${t['assignedToEmployeeName'] ?? '—'}',
                              style: const TextStyle(
                                  color: AppPalette.muted, fontSize: 11),
                            ),
                          ],
                        ),
                      ),
                      Text(
                        daysLate <= 1
                            ? 'منذ يوم'
                            : daysLate < 7
                                ? 'منذ $daysLate أيام'
                                : 'منذ ${(daysLate / 7).floor()} أسابيع',
                        style: const TextStyle(
                            color: AppPalette.muted, fontSize: 11),
                      ),
                    ],
                  ),
                ),
              );
            }).toList(),
          );
        },
      ),
    );
  }
}

// ─────────────────────── Employee — my attendance today ───────────────────────

class _MyAttendanceTodayCard extends StatelessWidget {
  const _MyAttendanceTodayCard({required this.repo, required this.employeeId});
  final HrRepository repo;
  final String? employeeId;

  @override
  Widget build(BuildContext context) {
    if (employeeId == null || employeeId!.isEmpty) return const SizedBox();
    final today = DateFormat('yyyy-MM-dd').format(DateTime.now());

    return StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
      stream: FirebaseFirestore.instance
          .collection('attendance_records')
          .where('employeeId', isEqualTo: employeeId)
          .where('date', isEqualTo: today)
          .snapshots(),
      builder: (context, snap) {
        final docs = snap.data?.docs ?? const [];
        final hasIn = docs.isNotEmpty;
        final hasOut = docs.any((d) => d.data()['checkOut'] != null);
        return _CardShell(
          icon: Icons.access_time_outlined,
          iconColor: AppPalette.primary,
          title: 'حضور اليوم',
          child: Padding(
            padding: const EdgeInsets.fromLTRB(16, 0, 16, 4),
            child: Row(
              children: [
                Expanded(
                  child: _statusPill(
                    label: 'حضور',
                    value: hasIn ? '✓' : '—',
                    color: hasIn ? AppPalette.success : AppPalette.muted,
                    bg: hasIn ? AppPalette.successBg : AppPalette.surface,
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: _statusPill(
                    label: 'انصراف',
                    value: hasOut ? '✓' : '—',
                    color: hasOut ? AppPalette.success : AppPalette.muted,
                    bg: hasOut ? AppPalette.successBg : AppPalette.surface,
                  ),
                ),
              ],
            ),
          ),
        );
      },
    );
  }

  Widget _statusPill({
    required String label,
    required String value,
    required Color color,
    required Color bg,
  }) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(8),
        border: Border.all(color: color.withValues(alpha: 0.3)),
      ),
      child: Column(
        children: [
          Text(label,
              style: const TextStyle(color: AppPalette.muted, fontSize: 11)),
          const SizedBox(height: 2),
          Text(
            value,
            style: TextStyle(
                fontSize: 20, fontWeight: FontWeight.bold, color: color),
          ),
        ],
      ),
    );
  }
}
