import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/material.dart';
import 'package:hamad_hr_mobile/models/app_user.dart';
import 'package:hamad_hr_mobile/services/hr_repository.dart';
import 'package:hamad_hr_mobile/theme/app_theme.dart';
import 'package:provider/provider.dart';

class TasksPage extends StatefulWidget {
  const TasksPage({super.key, required this.profile});
  final UserProfile profile;

  @override
  State<TasksPage> createState() => _TasksPageState();
}

class _TasksPageState extends State<TasksPage>
    with SingleTickerProviderStateMixin {
  late final TabController _tab;

  static const _statuses = ['open', 'in_progress', 'done', 'cancelled'];
  static const _statusLabels = {
    'open': 'مفتوحة',
    'in_progress': 'جارية',
    'done': 'منجزة',
    'cancelled': 'ملغاة',
  };

  @override
  void initState() {
    super.initState();
    _tab = TabController(length: 4, vsync: this);
  }

  @override
  void dispose() {
    _tab.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final repo = context.watch<HrRepository>();
    final profile = widget.profile;
    final empFilter = profile.canManageHr ? null : profile.employeeId;

    return Stack(
      fit: StackFit.expand,
      children: [
        StreamBuilder<List<Map<String, dynamic>>>(
          stream: repo.tasksStream(forEmployeeId: empFilter),
          builder: (context, snap) {
            if (!snap.hasData) {
              return const Center(child: CircularProgressIndicator());
            }
            final all = snap.data!;
            final counts = {for (final s in _statuses) s: 0};
            for (final r in all) {
              final s = '${r['status'] ?? 'open'}';
              counts[s] = (counts[s] ?? 0) + 1;
            }

            return Column(
              children: [
                Padding(
                  padding: const EdgeInsets.fromLTRB(16, 16, 16, 8),
                  child: Row(
                    mainAxisAlignment: MainAxisAlignment.end,
                    children: const [
                      Text('المهام',
                          style: TextStyle(
                              fontSize: 18,
                              fontWeight: FontWeight.bold,
                              color: AppPalette.onSurface)),
                      SizedBox(width: 6),
                      Icon(Icons.task_alt,
                          size: 18, color: AppPalette.muted),
                    ],
                  ),
                ),
                Container(
                  margin: const EdgeInsets.symmetric(horizontal: 16),
                  decoration: BoxDecoration(
                    color: Colors.white,
                    borderRadius: BorderRadius.circular(8),
                    border: Border.all(color: AppPalette.border),
                  ),
                  child: TabBar(
                    controller: _tab,
                    isScrollable: false,
                    indicator: BoxDecoration(
                      borderRadius: BorderRadius.circular(8),
                      color: AppPalette.primary,
                    ),
                    indicatorPadding: const EdgeInsets.all(4),
                    labelColor: Colors.white,
                    unselectedLabelColor: AppPalette.muted,
                    tabs: [
                      for (final s in _statuses)
                        Tab(
                          height: 44,
                          child: Row(
                            mainAxisAlignment: MainAxisAlignment.center,
                            children: [
                              Container(
                                width: 18,
                                height: 18,
                                alignment: Alignment.center,
                                decoration: BoxDecoration(
                                  color: AppPalette.muted
                                      .withValues(alpha: 0.2),
                                  shape: BoxShape.circle,
                                ),
                                child: Text('${counts[s]}',
                                    style: const TextStyle(fontSize: 9)),
                              ),
                              const SizedBox(width: 4),
                              Text(_statusLabels[s] ?? s,
                                  style: const TextStyle(fontSize: 11)),
                            ],
                          ),
                        ),
                    ],
                  ),
                ),
                Expanded(
                  child: TabBarView(
                    controller: _tab,
                    children: [
                      for (final s in _statuses)
                        _TasksList(
                          rows:
                              all.where((r) => '${r['status']}' == s).toList(),
                          repo: repo,
                          profile: profile,
                          onEdit: (r) => _edit(context, repo, r),
                        ),
                    ],
                  ),
                ),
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
              onPressed: () => _edit(context, repo, null),
              child: const Icon(Icons.add),
            ),
          ),
      ],
    );
  }

  Future<void> _edit(
      BuildContext context, HrRepository repo, Map<String, dynamic>? r) async {
    final isEdit = r != null;
    final title = TextEditingController(text: '${r?['title'] ?? ''}');
    final description =
        TextEditingController(text: '${r?['description'] ?? ''}');
    final due = TextEditingController(text: '${r?['dueDate'] ?? ''}');
    final search = TextEditingController();
    String priority = '${r?['priority'] ?? 'normal'}';
    final emps = await repo.employeesStream().first;
    final selectedIds = <String>{};
    if (isEdit) {
      final ids = r['assignedToEmployeeIds'];
      if (ids is List) {
        selectedIds.addAll(ids.map((e) => '$e'));
      } else if ('${r['assignedToEmployeeId'] ?? ''}'.isNotEmpty) {
        selectedIds.add('${r['assignedToEmployeeId']}');
      }
    }
    if (!context.mounted) return;
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setS) => AlertDialog(
          title: Text(isEdit ? 'تعديل مهمة' : 'مهمة جديدة'),
          content: SizedBox(
            width: 400,
            child: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  TextField(
                      controller: title,
                      decoration:
                          const InputDecoration(labelText: 'العنوان *')),
                  TextField(
                      controller: description,
                      decoration: const InputDecoration(
                          labelText: 'تفاصيل (اختياري)'),
                      maxLines: 3),
                  TextField(
                      controller: due,
                      decoration: const InputDecoration(
                          labelText: 'تاريخ الاستحقاق yyyy-MM-dd')),
                  DropdownButtonFormField<String>(
                    initialValue: priority,
                    decoration:
                        const InputDecoration(labelText: 'الأولوية'),
                    items: const [
                      DropdownMenuItem(value: 'low', child: Text('منخفضة')),
                      DropdownMenuItem(value: 'normal', child: Text('عادية')),
                      DropdownMenuItem(value: 'high', child: Text('عالية')),
                      DropdownMenuItem(
                          value: 'urgent', child: Text('عاجلة')),
                    ],
                    onChanged: (v) => setS(() => priority = v ?? 'normal'),
                  ),
                  const SizedBox(height: 8),
                  TextField(
                    controller: search,
                    decoration: const InputDecoration(
                      labelText: 'بحث موظف',
                      hintText: 'اكتب الاسم أو القسم',
                      prefixIcon: Icon(Icons.search),
                    ),
                    onChanged: (_) => setS(() {}),
                  ),
                  const SizedBox(height: 8),
                  Align(
                    alignment: Alignment.centerRight,
                    child: Text(
                      'إسناد إلى موظف أو أكثر *',
                      style: TextStyle(
                        fontSize: 12,
                        color: AppPalette.muted,
                      ),
                    ),
                  ),
                  const SizedBox(height: 6),
                  Container(
                    constraints: const BoxConstraints(maxHeight: 220),
                    decoration: BoxDecoration(
                      color: Colors.white,
                      borderRadius: BorderRadius.circular(8),
                      border: Border.all(color: AppPalette.border),
                    ),
                    child: ListView.builder(
                      shrinkWrap: true,
                      itemCount: emps
                          .where((e) {
                            final q = search.text.trim().toLowerCase();
                            if (q.isEmpty) return true;
                            return e.name.toLowerCase().contains(q) ||
                                e.department.toLowerCase().contains(q) ||
                                e.position.toLowerCase().contains(q);
                          })
                          .length,
                      itemBuilder: (context, i) {
                        final visible = emps.where((e) {
                          final q = search.text.trim().toLowerCase();
                          if (q.isEmpty) return true;
                          return e.name.toLowerCase().contains(q) ||
                              e.department.toLowerCase().contains(q) ||
                              e.position.toLowerCase().contains(q);
                        }).toList();
                        final e = visible[i];
                        final selected = selectedIds.contains(e.id);
                        return CheckboxListTile(
                          value: selected,
                          dense: true,
                          controlAffinity: ListTileControlAffinity.leading,
                          title: Text(e.name, textAlign: TextAlign.right),
                          subtitle: Text(
                            e.department,
                            textAlign: TextAlign.right,
                            style: const TextStyle(fontSize: 11),
                          ),
                          onChanged: (v) => setS(() {
                            if (v == true) {
                              selectedIds.add(e.id);
                            } else {
                              selectedIds.remove(e.id);
                            }
                          }),
                        );
                      },
                    ),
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
    if (ok != true || !context.mounted) return;
    if (title.text.trim().isEmpty || selectedIds.isEmpty) return;
    final selectedEmployees =
        emps.where((e) => selectedIds.contains(e.id)).toList();
    final assignedNames = selectedEmployees.map((e) => e.name).toList();
    if (isEdit) {
      await FirebaseFirestore.instance.collection('tasks').doc('${r['id']}').update({
        'title': title.text.trim(),
        'description': description.text.trim(),
        'assignedToEmployeeId': selectedEmployees.first.id,
        'assignedToEmployeeName': selectedEmployees.first.name,
        'assignedToEmployeeIds': selectedEmployees.map((e) => e.id).toList(),
        'assignedToEmployeeNames': assignedNames,
        'dueDate': due.text.trim(),
        'priority': priority,
        'updatedAt': FieldValue.serverTimestamp(),
      });
    } else {
      await repo.createTask(
        title: title.text.trim(),
        description: description.text.trim(),
        assignedToEmployeeId: selectedEmployees.first.id,
        assignedToEmployeeName: selectedEmployees.first.name,
        assignedToEmployeeIds: selectedEmployees.map((e) => e.id).toList(),
        assignedToEmployeeNames: assignedNames,
        dueDate: due.text.trim(),
        priority: priority,
        createdByUid: widget.profile.uid,
        createdByName: widget.profile.displayName,
      );
    }
  }
}

class _TasksList extends StatelessWidget {
  const _TasksList({
    required this.rows,
    required this.repo,
    required this.profile,
    required this.onEdit,
  });
  final List<Map<String, dynamic>> rows;
  final HrRepository repo;
  final UserProfile profile;
  final void Function(Map<String, dynamic>) onEdit;

  Color _priColor(String p) {
    switch (p) {
      case 'urgent':
        return AppPalette.destructive;
      case 'high':
        return AppPalette.warning;
      case 'low':
        return AppPalette.success;
      case 'normal':
      default:
        return AppPalette.secondary;
    }
  }

  String _priLabel(String p) {
    switch (p) {
      case 'urgent':
        return 'عاجلة';
      case 'high':
        return 'عالية';
      case 'low':
        return 'منخفضة';
      case 'normal':
      default:
        return 'عادية';
    }
  }

  @override
  Widget build(BuildContext context) {
    if (rows.isEmpty) {
      return const Center(
          child: Text('لا مهام في هذه الفئة',
              style: TextStyle(color: AppPalette.muted)));
    }
    return ListView.builder(
      padding: const EdgeInsets.fromLTRB(16, 12, 16, 96),
      itemCount: rows.length,
      itemBuilder: (context, i) {
        final r = rows[i];
        final id = '${r['id'] ?? ''}';
        final pri = '${r['priority'] ?? 'normal'}';
        final priColor = _priColor(pri);
        final assignedIds = (r['assignedToEmployeeIds'] as List?)
                ?.map((e) => '$e')
                .toList() ??
            ['${r['assignedToEmployeeId'] ?? ''}'];
        final assignedNames = (r['assignedToEmployeeNames'] as List?)
                ?.map((e) => '$e')
                .where((e) => e.isNotEmpty)
                .join('، ') ??
            '${r['assignedToEmployeeName'] ?? ''}';
        final mine = profile.employeeId != null &&
            assignedIds.contains(profile.employeeId);
        final canModify = profile.canManageHr || mine;

        return Padding(
          padding: const EdgeInsets.only(bottom: 10),
          child: Container(
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: AppPalette.border),
              boxShadow: [
                BoxShadow(
                  color: priColor.withValues(alpha: 0.05),
                  blurRadius: 4,
                  offset: const Offset(0, 1),
                ),
              ],
            ),
            child: Stack(
              children: [
                Positioned.directional(
                  textDirection: Directionality.of(context),
                  start: 0,
                  top: 0,
                  bottom: 0,
                  child: Container(
                    width: 4,
                    decoration: BoxDecoration(
                      color: priColor,
                      borderRadius: const BorderRadius.horizontal(
                          right: Radius.circular(12)),
                    ),
                  ),
                ),
                Padding(
                  padding: const EdgeInsets.all(14).copyWith(left: 18),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Container(
                            padding: const EdgeInsets.symmetric(
                                horizontal: 8, vertical: 2),
                            decoration: BoxDecoration(
                              color: priColor.withValues(alpha: 0.1),
                              borderRadius: BorderRadius.circular(20),
                            ),
                            child: Row(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                Icon(Icons.flag,
                                    size: 10, color: priColor),
                                const SizedBox(width: 2),
                                Text(_priLabel(pri),
                                    style: TextStyle(
                                        fontSize: 10,
                                        color: priColor,
                                        fontWeight: FontWeight.w600)),
                              ],
                            ),
                          ),
                          const Spacer(),
                          Expanded(
                            child: Text('${r['title'] ?? 'مهمة'}',
                                textAlign: TextAlign.right,
                                style: const TextStyle(
                                    fontSize: 14,
                                    fontWeight: FontWeight.bold)),
                          ),
                        ],
                      ),
                      const SizedBox(height: 8),
                      Row(
                        mainAxisAlignment: MainAxisAlignment.end,
                        children: [
                          Flexible(
                            child: Text(
                              assignedNames,
                              textAlign: TextAlign.right,
                              style: const TextStyle(
                                  fontSize: 12,
                                  color: AppPalette.onSurface),
                            ),
                          ),
                          const SizedBox(width: 4),
                          const Text('المُسند إليه:',
                              style: TextStyle(
                                  fontSize: 12, color: AppPalette.muted)),
                          const SizedBox(width: 4),
                          const Icon(Icons.person_outline,
                              size: 14, color: AppPalette.muted),
                        ],
                      ),
                      const SizedBox(height: 4),
                      Row(
                        mainAxisAlignment: MainAxisAlignment.end,
                        children: [
                          Text('${r['createdByName'] ?? '—'}',
                              style: const TextStyle(
                                  fontSize: 12, color: AppPalette.muted)),
                          const SizedBox(width: 4),
                          const Text('من:',
                              style: TextStyle(
                                  fontSize: 12, color: AppPalette.muted)),
                          const SizedBox(width: 4),
                          const Icon(Icons.account_tree_outlined,
                              size: 14, color: AppPalette.muted),
                        ],
                      ),
                      if ('${r['dueDate'] ?? ''}'.isNotEmpty) ...[
                        const SizedBox(height: 4),
                        Row(
                          mainAxisAlignment: MainAxisAlignment.end,
                          children: [
                            Text('${r['dueDate']}',
                                style: const TextStyle(
                                    fontSize: 11,
                                    fontFamily: 'monospace',
                                    color: AppPalette.muted)),
                            const SizedBox(width: 4),
                            const Icon(Icons.calendar_today,
                                size: 12, color: AppPalette.muted),
                          ],
                        ),
                      ],
                      if (canModify) ...[
                        const SizedBox(height: 10),
                        const Divider(height: 1),
                        Row(
                          children: [
                            if (profile.canManageHr) ...[
                              IconButton(
                                onPressed: () async {
                                  await FirebaseFirestore.instance
                                      .collection('tasks')
                                      .doc(id)
                                      .delete();
                                },
                                icon: const Icon(Icons.delete_outline,
                                    size: 18,
                                    color: AppPalette.destructive),
                                visualDensity: VisualDensity.compact,
                              ),
                              IconButton(
                                onPressed: () => onEdit(r),
                                icon: const Icon(Icons.edit_outlined,
                                    size: 18),
                                visualDensity: VisualDensity.compact,
                              ),
                            ],
                            const Spacer(),
                            DropdownButton<String>(
                              value: '${r['status'] ?? 'open'}',
                              underline: const SizedBox(),
                              isDense: true,
                              hint: const Text('تغيير الحالة',
                                  style: TextStyle(fontSize: 11)),
                              items: const [
                                DropdownMenuItem(
                                    value: 'open', child: Text('مفتوحة')),
                                DropdownMenuItem(
                                    value: 'in_progress',
                                    child: Text('جارية')),
                                DropdownMenuItem(
                                    value: 'done', child: Text('منجزة')),
                                DropdownMenuItem(
                                    value: 'cancelled',
                                    child: Text('ملغاة')),
                              ],
                              onChanged: (v) {
                                if (v != null) {
                                  repo.updateTaskStatus(id, v);
                                }
                              },
                            ),
                          ],
                        ),
                      ],
                    ],
                  ),
                ),
              ],
            ),
          ),
        );
      },
    );
  }
}
