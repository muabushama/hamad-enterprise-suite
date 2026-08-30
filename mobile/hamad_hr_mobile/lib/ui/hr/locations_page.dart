import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/material.dart';
import 'package:hamad_hr_mobile/models/app_user.dart';
import 'package:hamad_hr_mobile/services/hr_repository.dart';
import 'package:hamad_hr_mobile/theme/app_theme.dart';
import 'package:provider/provider.dart';

class LocationsPage extends StatelessWidget {
  const LocationsPage({super.key, required this.profile});

  final UserProfile profile;

  static const _types = [
    {'key': 'store', 'label': 'محل/كاشير'},
    {'key': 'warehouse', 'label': 'مخزن'},
    {'key': 'office', 'label': 'مكتب إداري'},
    {'key': 'site', 'label': 'موقع عمل'},
  ];

  IconData _iconFor(String t) {
    switch (t) {
      case 'store':
        return Icons.storefront_outlined;
      case 'warehouse':
        return Icons.warehouse_outlined;
      case 'office':
        return Icons.business_outlined;
      case 'site':
        return Icons.location_on_outlined;
      default:
        return Icons.place_outlined;
    }
  }

  Color _colorFor(String t) {
    switch (t) {
      case 'store':
        return AppPalette.primary;
      case 'warehouse':
        return AppPalette.warning;
      case 'office':
        return AppPalette.purple;
      case 'site':
        return AppPalette.success;
      default:
        return AppPalette.muted;
    }
  }

  Color _bgFor(String t) {
    switch (t) {
      case 'store':
        return AppPalette.tintBlue;
      case 'warehouse':
        return AppPalette.tintOrange;
      case 'office':
        return AppPalette.tintPurple;
      case 'site':
        return AppPalette.tintGreen;
      default:
        return AppPalette.mutedSoft;
    }
  }

  @override
  Widget build(BuildContext context) {
    final repo = context.watch<HrRepository>();
    final canEdit = profile.canManageHr;

    return Stack(
      fit: StackFit.expand,
      children: [
        StreamBuilder<List<Map<String, dynamic>>>(
          stream: repo.locationsStream(),
          builder: (context, snap) {
            if (!snap.hasData) {
              return const Center(child: CircularProgressIndicator());
            }
            final rows = snap.data!;
            return ListView(
              padding: const EdgeInsets.fromLTRB(16, 16, 16, 96),
              children: [
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    if (canEdit)
                      OutlinedButton.icon(
                        onPressed: () => _edit(context, null),
                        icon: const Icon(Icons.add, size: 16),
                        label: const Text('موقع جديد'),
                        style: OutlinedButton.styleFrom(
                          padding: const EdgeInsets.symmetric(
                              horizontal: 12, vertical: 8),
                        ),
                      ),
                    const Expanded(
                      child: Padding(
                        padding: EdgeInsetsDirectional.only(start: 12),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.end,
                          children: [
                            Text('أماكن العمل والحضور',
                                style: TextStyle(
                                    fontSize: 18,
                                    fontWeight: FontWeight.bold,
                                    color: AppPalette.onSurface)),
                            SizedBox(height: 4),
                            Text(
                                'مخازن، محلات، مكاتب — يختارها الموظف عند تسجيل الحضور.',
                                style: TextStyle(
                                    fontSize: 11,
                                    color: AppPalette.muted)),
                          ],
                        ),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 16),
                if (rows.isEmpty)
                  _emptyState()
                else
                  ...rows.map((r) => Padding(
                        padding: const EdgeInsets.only(bottom: 12),
                        child: _LocationCard(
                          location: r,
                          icon: _iconFor('${r['type'] ?? ''}'),
                          color: _colorFor('${r['type'] ?? ''}'),
                          bg: _bgFor('${r['type'] ?? ''}'),
                          canEdit: canEdit,
                          onEdit: () => _edit(context, r),
                          onDelete: canEdit
                              ? () async {
                                  await FirebaseFirestore.instance
                                      .collection('work_locations')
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
          Icon(Icons.location_on_outlined,
              size: 48, color: AppPalette.muted.withValues(alpha: 0.4)),
          const SizedBox(height: 8),
          const Text('لا أماكن عمل مسجّلة',
              style: TextStyle(color: AppPalette.muted)),
        ],
      ),
    );
  }

  Future<void> _edit(BuildContext context, Map<String, dynamic>? r) async {
    final isEdit = r != null;
    final name = TextEditingController(text: '${r?['name'] ?? ''}');
    final addr = TextEditingController(text: '${r?['address'] ?? ''}');
    final code = TextEditingController(text: '${r?['code'] ?? ''}');
    final notes = TextEditingController(text: '${r?['notes'] ?? ''}');
    String type = '${r?['type'] ?? 'store'}';

    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(isEdit ? 'تعديل الموقع' : 'موقع جديد'),
        content: SizedBox(
          width: 400,
          child: SingleChildScrollView(
            child: StatefulBuilder(
              builder: (ctx, setSt) => Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  TextField(
                      controller: name,
                      decoration: const InputDecoration(
                          labelText: 'اسم الموقع *')),
                  const SizedBox(height: 8),
                  DropdownButtonFormField<String>(
                    initialValue: type,
                    items: [
                      for (final t in _types)
                        DropdownMenuItem(
                            value: t['key']!, child: Text(t['label']!)),
                    ],
                    onChanged: (v) => setSt(() => type = v ?? 'store'),
                    decoration: const InputDecoration(labelText: 'النوع'),
                  ),
                  const SizedBox(height: 8),
                  TextField(
                      controller: code,
                      decoration: const InputDecoration(
                          labelText: 'كود المخزن (مثل MK126)')),
                  const SizedBox(height: 8),
                  TextField(
                      controller: addr,
                      decoration:
                          const InputDecoration(labelText: 'العنوان')),
                  const SizedBox(height: 8),
                  TextField(
                      controller: notes,
                      maxLines: 2,
                      decoration:
                          const InputDecoration(labelText: 'ملاحظات')),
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
      'address': addr.text.trim(),
      'code': code.text.trim(),
      'type': type,
      'notes': notes.text.trim(),
      'updatedAt': FieldValue.serverTimestamp(),
    };
    if (!isEdit) {
      data['createdAt'] = FieldValue.serverTimestamp();
      await FirebaseFirestore.instance.collection('work_locations').add(data);
    } else {
      await FirebaseFirestore.instance
          .collection('work_locations')
          .doc('${r['id']}')
          .update(data);
    }
    if (context.mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(isEdit ? 'تم التعديل' : 'تم إضافة الموقع')),
      );
    }
  }
}

class _LocationCard extends StatelessWidget {
  const _LocationCard({
    required this.location,
    required this.icon,
    required this.color,
    required this.bg,
    required this.canEdit,
    required this.onEdit,
    this.onDelete,
  });

  final Map<String, dynamic> location;
  final IconData icon;
  final Color color;
  final Color bg;
  final bool canEdit;
  final VoidCallback onEdit;
  final VoidCallback? onDelete;

  @override
  Widget build(BuildContext context) {
    final name = '${location['name'] ?? ''}';
    final addr = '${location['address'] ?? ''}';
    final code = '${location['code'] ?? ''}';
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
            children: [
              Container(
                width: 44,
                height: 44,
                alignment: Alignment.center,
                decoration:
                    BoxDecoration(color: bg, shape: BoxShape.circle),
                child: Icon(icon, color: color, size: 22),
              ),
              const Spacer(),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.end,
                  children: [
                    Text(
                      addr.isNotEmpty ? '$name — $addr' : name,
                      style: const TextStyle(
                          fontSize: 14,
                          fontWeight: FontWeight.bold,
                          color: AppPalette.onSurface),
                    ),
                    const SizedBox(height: 4),
                    Row(
                      mainAxisSize: MainAxisSize.min,
                      mainAxisAlignment: MainAxisAlignment.end,
                      children: [
                        Container(
                          padding: const EdgeInsets.symmetric(
                              horizontal: 8, vertical: 2),
                          decoration: BoxDecoration(
                            color: AppPalette.mutedSoft,
                            borderRadius: BorderRadius.circular(20),
                          ),
                          child: const Text('النوع: محل',
                              style: TextStyle(
                                  fontSize: 10, color: AppPalette.muted)),
                        ),
                        if (code.isNotEmpty) ...[
                          const SizedBox(width: 6),
                          Container(
                            padding: const EdgeInsets.symmetric(
                                horizontal: 8, vertical: 2),
                            decoration: BoxDecoration(
                              color: bg,
                              borderRadius: BorderRadius.circular(20),
                            ),
                            child: Text(code,
                                style: TextStyle(
                                    fontSize: 10,
                                    color: color,
                                    fontFamily: 'monospace',
                                    fontWeight: FontWeight.w600)),
                          ),
                        ],
                      ],
                    ),
                  ],
                ),
              ),
            ],
          ),
          if (canEdit) ...[
            const SizedBox(height: 8),
            const Divider(height: 1),
            const SizedBox(height: 4),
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
                  label:
                      const Text('تعديل', style: TextStyle(fontSize: 12)),
                ),
              ],
            ),
          ],
        ],
      ),
    );
  }
}
