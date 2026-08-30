import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/material.dart';
import 'package:hamad_hr_mobile/models/app_user.dart';
import 'package:hamad_hr_mobile/services/hr_repository.dart';
import 'package:hamad_hr_mobile/theme/app_theme.dart';
import 'package:provider/provider.dart';

class DepartmentsPage extends StatelessWidget {
  const DepartmentsPage({super.key, required this.profile});

  final UserProfile profile;

  List<Map<String, dynamic>> _sortedTree(List<Map<String, dynamic>> raw) {
    final ids = raw.map((e) => '${e['id']}').toSet();
    final byParent = <String?, List<Map<String, dynamic>>>{};
    for (final n in raw) {
      var p = n['parentId'] as String?;
      if (p != null && !ids.contains(p)) p = null;
      byParent.putIfAbsent(p, () => []).add(n);
    }
    for (final list in byParent.values) {
      list.sort((a, b) => '${a['name']}'.compareTo('${b['name']}'));
    }
    final out = <Map<String, dynamic>>[];
    void walk(String? pid, int depth) {
      final kids = byParent[pid] ?? [];
      for (final k in kids) {
        out.add({...k, '_depth': depth});
        walk(k['id'] as String, depth + 1);
      }
    }

    walk(null, 0);
    return out;
  }

  @override
  Widget build(BuildContext context) {
    final repo = context.watch<HrRepository>();
    final canEdit = profile.canManageHr;

    return Stack(
      fit: StackFit.expand,
      children: [
        StreamBuilder<List<Map<String, dynamic>>>(
          stream: repo.departmentsStream(),
          builder: (context, snap) {
            if (snap.hasError) {
              return Center(child: Text('خطأ: ${snap.error}'));
            }
            if (!snap.hasData) {
              return const Center(child: CircularProgressIndicator());
            }
            return StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
              stream: FirebaseFirestore.instance
                  .collection('employees')
                  .snapshots(),
              builder: (context, empSnap) {
                final byDept = <String, int>{};
                for (final d
                    in empSnap.data?.docs ?? const <QueryDocumentSnapshot<Map<String, dynamic>>>[]) {
                  final dep = '${d.data()['department'] ?? ''}';
                  byDept[dep] = (byDept[dep] ?? 0) + 1;
                }
                final raw = snap.data!;
                if (raw.isEmpty) {
                  return _emptyState();
                }
                final rows = _sortedTree(raw);
                return ListView(
                  padding: const EdgeInsets.fromLTRB(16, 16, 16, 96),
                  children: [
                    const Text('الأقسام والهيكل',
                        style: TextStyle(
                            fontSize: 18,
                            fontWeight: FontWeight.bold,
                            color: AppPalette.onSurface)),
                    const SizedBox(height: 12),
                    Container(
                      decoration: BoxDecoration(
                        color: Colors.white,
                        borderRadius: BorderRadius.circular(12),
                        border: Border.all(color: AppPalette.border),
                      ),
                      child: Column(
                        children: rows.asMap().entries.map((entry) {
                          final r = entry.value;
                          final depth = (r['_depth'] as int?) ?? 0;
                          final name = '${r['name'] ?? ''}';
                          final empCount = byDept[name] ?? 0;
                          final isLast = entry.key == rows.length - 1;
                          return _DeptRow(
                            name: name,
                            depth: depth,
                            empCount: empCount,
                            isLast: isLast,
                            canEdit: canEdit,
                            onDelete: canEdit
                                ? () async {
                                    await FirebaseFirestore.instance
                                        .collection('departments')
                                        .doc('${r['id']}')
                                        .delete();
                                  }
                                : null,
                          );
                        }).toList(),
                      ),
                    ),
                  ],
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
              onPressed: () => _add(context, repo),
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
          Icon(Icons.account_tree_outlined,
              size: 56, color: AppPalette.muted.withValues(alpha: 0.4)),
          const SizedBox(height: 12),
          const Text('لا أقسام بعد',
              style: TextStyle(color: AppPalette.muted, fontSize: 14)),
          const SizedBox(height: 4),
          const Text('أضف قسماً من زر +',
              style: TextStyle(color: AppPalette.muted, fontSize: 12)),
        ],
      ),
    );
  }

  Future<void> _add(BuildContext context, HrRepository repo) async {
    final name = TextEditingController();
    final raw = await repo.departmentsStream().first;
    if (!context.mounted) return;
    String? parentId;

    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('قسم جديد'),
        content: SizedBox(
          width: 400,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              TextField(
                  controller: name,
                  decoration:
                      const InputDecoration(labelText: 'اسم القسم *')),
              const SizedBox(height: 12),
              DropdownButtonFormField<String>(
                initialValue: parentId,
                items: [
                  const DropdownMenuItem(
                      value: null, child: Text('— القسم الأساسي —')),
                  for (final d in raw)
                    DropdownMenuItem(
                      value: '${d['id']}',
                      child: Text('${d['name']}'),
                    ),
                ],
                onChanged: (v) => parentId = v,
                decoration:
                    const InputDecoration(labelText: 'القسم الأساسي (اختياري)'),
              ),
              const SizedBox(height: 6),
              const Align(
                alignment: Alignment.centerRight,
                child: Text(
                  'عند اختيار قسم أساسي سيُحفظ هذا القسم كـ «قسم فرعي».',
                  style: TextStyle(fontSize: 11, color: AppPalette.muted),
                ),
              ),
            ],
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

    if (ok != true || !context.mounted) return;
    if (name.text.trim().isEmpty) return;
    await repo.addDepartment(
      name: name.text.trim(),
      parentId: parentId,
    );
    if (context.mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('تم إضافة القسم')),
      );
    }
  }
}

class _DeptRow extends StatelessWidget {
  const _DeptRow({
    required this.name,
    required this.depth,
    required this.empCount,
    required this.isLast,
    required this.canEdit,
    this.onDelete,
  });

  final String name;
  final int depth;
  final int empCount;
  final bool isLast;
  final bool canEdit;
  final VoidCallback? onDelete;

  @override
  Widget build(BuildContext context) {
    return Container(
      decoration: BoxDecoration(
        border: isLast
            ? null
            : const Border(bottom: BorderSide(color: AppPalette.borderSoft)),
      ),
      padding: EdgeInsetsDirectional.fromSTEB(16 + depth * 16.0, 14, 16, 14),
      child: Row(
        children: [
          if (canEdit)
            IconButton(
              padding: EdgeInsets.zero,
              constraints:
                  const BoxConstraints(minWidth: 28, minHeight: 28),
              icon: const Icon(Icons.more_vert,
                  size: 18, color: AppPalette.muted),
              onPressed: () {
                showModalBottomSheet<void>(
                  context: context,
                  builder: (ctx) => SafeArea(
                    child: Wrap(
                      children: [
                        ListTile(
                          leading: const Icon(Icons.delete_outline,
                              color: AppPalette.destructive),
                          title: const Text('حذف القسم'),
                          onTap: () {
                            Navigator.pop(ctx);
                            onDelete?.call();
                          },
                        ),
                      ],
                    ),
                  ),
                );
              },
            ),
          Expanded(
            child: Row(
              mainAxisAlignment: MainAxisAlignment.end,
              children: [
                Container(
                  margin: const EdgeInsetsDirectional.only(end: 8),
                  padding: const EdgeInsets.symmetric(
                      horizontal: 8, vertical: 2),
                  decoration: BoxDecoration(
                    color: AppPalette.mutedSoft,
                    borderRadius: BorderRadius.circular(20),
                  ),
                  child: Text(
                    '$empCount موظف',
                    style: const TextStyle(
                        fontSize: 11, color: AppPalette.muted),
                  ),
                ),
                Flexible(
                  child: Text(
                    name,
                    style: const TextStyle(
                        fontSize: 13,
                        fontWeight: FontWeight.w600,
                        color: AppPalette.onSurface),
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
                const SizedBox(width: 8),
                const Icon(Icons.account_tree_outlined,
                    size: 16, color: AppPalette.muted),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
