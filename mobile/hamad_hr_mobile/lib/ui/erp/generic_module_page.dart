import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/material.dart';
import 'package:hamad_hr_mobile/constants/system_credentials.dart';
import 'package:hamad_hr_mobile/models/app_user.dart';
import 'package:hamad_hr_mobile/theme/app_theme.dart';

/// تعريف حقل واحد في النموذج العام.
class ModuleField {
  const ModuleField({
    required this.key,
    required this.label,
    this.hint,
    this.keyboardType,
    this.required = false,
    this.maxLines = 1,
    this.options,
    this.prefix,
  });

  final String key;
  final String label;
  final String? hint;
  final TextInputType? keyboardType;
  final bool required;
  final int maxLines;

  /// إذا تم تعيينها، سيُعرض الحقل كـ DropdownButton.
  final List<String>? options;

  /// نص بادئة (مثل "EGP" أو "MK").
  final String? prefix;
}

/// صفحة عامّة لإدارة مجموعة Firestore — قائمة + إضافة + تعديل + حذف.
/// تُستخدم لكل وحدات ERP (مخازن، فواتير، عملاء…) دون تكرار الكود.
class GenericModulePage extends StatefulWidget {
  const GenericModulePage({
    super.key,
    required this.profile,
    required this.collectionName,
    required this.titleSingular,
    required this.titlePlural,
    required this.fields,
    required this.titleField,
    this.subtitleField,
    this.icon = Icons.folder_open_rounded,
    this.iconColor = AppPalette.primary,
    this.iconBg = AppPalette.tintBlue,
    this.permissionKey,
    this.codePrefix,
    this.includeYearInCode = false,
    this.extraHeader,
  });

  final UserProfile profile;
  final String collectionName;
  final String titleSingular;
  final String titlePlural;
  final List<ModuleField> fields;

  /// حقل العرض الرئيسي للبطاقة.
  final String titleField;

  /// حقل العرض الثانوي.
  final String? subtitleField;

  final IconData icon;
  final Color iconColor;
  final Color iconBg;

  /// مفتاح الصلاحية (إن وجد). بدونه، أي مستخدم admin/hr يمكنه التعديل.
  final String? permissionKey;

  /// بادئة الكود التلقائي (مثل MK لـ مخازن).
  final String? codePrefix;
  final bool includeYearInCode;

  /// محتوى يُعرض فوق القائمة (مثل بطاقات إحصائية).
  final Widget? extraHeader;

  @override
  State<GenericModulePage> createState() => _GenericModulePageState();
}

class _GenericModulePageState extends State<GenericModulePage> {
  bool _canEdit() {
    final p = widget.profile;
    if (p.isAdmin) return true;
    final permKey = widget.permissionKey;
    if (permKey == null) return p.isHr;
    return p.can(permKey);
  }

  String _generateCode(int sequence) {
    final yr =
        widget.includeYearInCode ? DateTime.now().year.toString() : '';
    final num = sequence.toString().padLeft(3, '0');
    return '${widget.codePrefix ?? ''}$yr$num';
  }

  bool _needsCurrencyField() {
    return widget.fields.any((f) {
      final k = f.key.toLowerCase();
      return k.contains('amount') ||
          k.contains('price') ||
          k.contains('cost') ||
          k.contains('balance') ||
          k.contains('total');
    });
  }

  @override
  Widget build(BuildContext context) {
    return Stack(
      fit: StackFit.expand,
      children: [
        StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
          stream: FirebaseFirestore.instance
              .collection(widget.collectionName)
              .snapshots(),
          builder: (context, snap) {
            if (snap.hasError) {
              return Center(
                child: Padding(
                  padding: const EdgeInsets.all(24),
                  child: Text('خطأ: ${snap.error}',
                      style: const TextStyle(color: AppPalette.destructive)),
                ),
              );
            }
            if (!snap.hasData) {
              return const Center(child: CircularProgressIndicator());
            }
            final docs = snap.data!.docs;
            final list = docs
                .map((d) => <String, dynamic>{...d.data(), 'id': d.id})
                .toList()
              ..sort((a, b) => '${a[widget.titleField] ?? ''}'
                  .compareTo('${b[widget.titleField] ?? ''}'));

            return ListView(
              padding: const EdgeInsets.fromLTRB(16, 16, 16, 96),
              children: [
                _Header(
                  title: widget.titlePlural,
                  icon: widget.icon,
                  iconColor: widget.iconColor,
                  iconBg: widget.iconBg,
                  count: list.length,
                ),
                const SizedBox(height: 16),
                if (widget.extraHeader != null) ...[
                  widget.extraHeader!,
                  const SizedBox(height: 16),
                ],
                if (list.isEmpty)
                  Container(
                    padding: const EdgeInsets.all(40),
                    alignment: Alignment.center,
                    decoration: BoxDecoration(
                      color: Colors.white,
                      borderRadius: BorderRadius.circular(12),
                      border: Border.all(color: AppPalette.border),
                    ),
                    child: Column(
                      children: [
                        Icon(widget.icon,
                            size: 48,
                            color: AppPalette.muted.withValues(alpha: 0.4)),
                        const SizedBox(height: 8),
                        Text(
                          'لا توجد ${widget.titlePlural} بعد',
                          style: const TextStyle(color: AppPalette.muted),
                        ),
                      ],
                    ),
                  )
                else
                  ...list.map((item) => Padding(
                        padding: const EdgeInsets.only(bottom: 8),
                        child: _ItemCard(
                          item: item,
                          titleField: widget.titleField,
                          subtitleField: widget.subtitleField,
                          icon: widget.icon,
                          iconColor: widget.iconColor,
                          iconBg: widget.iconBg,
                          canEdit: _canEdit(),
                          onEdit: () => _openForm(context, item: item),
                          onDelete: () => _confirmDelete(context, item),
                        ),
                      )),
              ],
            );
          },
        ),
        if (_canEdit())
          Positioned(
            bottom: 16,
            left: 16,
            child: FloatingActionButton(
              onPressed: () => _openForm(context),
              backgroundColor: AppPalette.primary,
              child: const Icon(Icons.add, color: Colors.white),
            ),
          ),
      ],
    );
  }

  Future<void> _openForm(BuildContext context,
      {Map<String, dynamic>? item}) async {
    final isEdit = item != null;
    final controllers = <String, TextEditingController>{};
    final values = <String, String>{};

    for (final f in widget.fields) {
      controllers[f.key] =
          TextEditingController(text: '${item?[f.key] ?? ''}');
      values[f.key] = '${item?[f.key] ?? ''}';
    }
    final needsCurrency = _needsCurrencyField();
    if (needsCurrency) {
      values['currency'] = '${item?['currency'] ?? 'EGP'}';
    }

    final saved = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setSt) => AlertDialog(
          title: Text(isEdit
              ? 'تعديل ${widget.titleSingular}'
              : '${widget.titleSingular} جديد'),
          content: SizedBox(
            width: 420,
            child: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  for (final f in widget.fields) ...[
                    Padding(
                      padding: const EdgeInsets.symmetric(vertical: 6),
                      child: f.options != null
                          ? DropdownButtonFormField<String>(
                              initialValue: (values[f.key]?.isNotEmpty ?? false)
                                  ? values[f.key]
                                  : null,
                              items: f.options!
                                  .map((o) => DropdownMenuItem(
                                      value: o, child: Text(o)))
                                  .toList(),
                              onChanged: (v) =>
                                  setSt(() => values[f.key] = v ?? ''),
                              decoration: InputDecoration(
                                labelText:
                                    f.label + (f.required ? ' *' : ''),
                                hintText: f.hint,
                              ),
                            )
                          : TextField(
                              controller: controllers[f.key],
                              keyboardType: f.keyboardType,
                              maxLines: f.maxLines,
                              decoration: InputDecoration(
                                labelText:
                                    f.label + (f.required ? ' *' : ''),
                                hintText: f.hint,
                                prefixText: f.prefix,
                              ),
                              onChanged: (v) => values[f.key] = v,
                            ),
                    ),
                  ],
                  if (needsCurrency)
                    Padding(
                      padding: const EdgeInsets.symmetric(vertical: 6),
                      child: DropdownButtonFormField<String>(
                        initialValue: values['currency'],
                        items: kCurrencyCodes
                            .map(
                              (code) => DropdownMenuItem(
                                value: code,
                                child: Text(currencyLabel(code)),
                              ),
                            )
                            .toList(),
                        onChanged: (v) =>
                            setSt(() => values['currency'] = v ?? 'EGP'),
                        decoration:
                            const InputDecoration(labelText: 'العملة'),
                      ),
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
              onPressed: () {
                final missing = widget.fields
                    .where((f) =>
                        f.required &&
                        (values[f.key]?.trim().isEmpty ?? true))
                    .toList();
                if (missing.isNotEmpty) {
                  ScaffoldMessenger.of(ctx).showSnackBar(
                    SnackBar(
                        content:
                            Text('املأ الحقول: ${missing.map((f) => f.label).join(", ")}')),
                  );
                  return;
                }
                Navigator.pop(ctx, true);
              },
              child: const Text('حفظ'),
            ),
          ],
        ),
      ),
    );

    if (saved != true) return;

    try {
      final docs = await FirebaseFirestore.instance
          .collection(widget.collectionName)
          .get();
      final data = <String, dynamic>{
        for (final f in widget.fields)
          f.key: f.options != null
              ? values[f.key]
              : controllers[f.key]?.text.trim() ?? '',
        if (needsCurrency) 'currency': values['currency'] ?? 'EGP',
        'updatedAt': FieldValue.serverTimestamp(),
      };

      if (!isEdit) {
        data['createdAt'] = FieldValue.serverTimestamp();
        if (widget.codePrefix != null) {
          data['code'] = _generateCode(docs.docs.length + 1);
        }
        await FirebaseFirestore.instance
            .collection(widget.collectionName)
            .add(data);
      } else {
        await FirebaseFirestore.instance
            .collection(widget.collectionName)
            .doc(item['id'])
            .update(data);
      }
      if (mounted && context.mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(isEdit ? 'تم التعديل' : 'تم الحفظ')),
        );
      }
    } catch (e) {
      if (mounted && context.mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('فشل الحفظ: $e')),
        );
      }
    }
  }

  Future<void> _confirmDelete(
      BuildContext context, Map<String, dynamic> item) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('تأكيد الحذف'),
        content: Text(
            'هل أنت متأكد من حذف "${item[widget.titleField] ?? ''}"؟'),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('إلغاء'),
          ),
          FilledButton(
            style: FilledButton.styleFrom(
                backgroundColor: AppPalette.destructive),
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('حذف'),
          ),
        ],
      ),
    );
    if (ok != true) return;
    try {
      await FirebaseFirestore.instance
          .collection(widget.collectionName)
          .doc(item['id'])
          .delete();
      if (mounted && context.mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('تم الحذف')),
        );
      }
    } catch (e) {
      if (mounted && context.mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('فشل الحذف: $e')),
        );
      }
    }
  }
}

class _Header extends StatelessWidget {
  const _Header({
    required this.title,
    required this.icon,
    required this.iconColor,
    required this.iconBg,
    required this.count,
  });
  final String title;
  final IconData icon;
  final Color iconColor;
  final Color iconBg;
  final int count;

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                title,
                style: const TextStyle(
                    fontSize: 20,
                    fontWeight: FontWeight.bold,
                    color: AppPalette.onSurface),
              ),
              const SizedBox(height: 4),
              Text('$count عنصر',
                  style: const TextStyle(
                      color: AppPalette.muted, fontSize: 12)),
            ],
          ),
        ),
        Container(
          width: 44,
          height: 44,
          alignment: Alignment.center,
          decoration: BoxDecoration(color: iconBg, shape: BoxShape.circle),
          child: Icon(icon, color: iconColor, size: 22),
        ),
      ],
    );
  }
}

class _ItemCard extends StatelessWidget {
  const _ItemCard({
    required this.item,
    required this.titleField,
    required this.subtitleField,
    required this.icon,
    required this.iconColor,
    required this.iconBg,
    required this.canEdit,
    required this.onEdit,
    required this.onDelete,
  });

  final Map<String, dynamic> item;
  final String titleField;
  final String? subtitleField;
  final IconData icon;
  final Color iconColor;
  final Color iconBg;
  final bool canEdit;
  final VoidCallback onEdit;
  final VoidCallback onDelete;

  @override
  Widget build(BuildContext context) {
    final code = '${item['code'] ?? ''}';
    final currency = '${item['currency'] ?? ''}';
    return Container(
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: AppPalette.border),
      ),
      padding: const EdgeInsets.all(12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Container(
                width: 40,
                height: 40,
                alignment: Alignment.center,
                decoration:
                    BoxDecoration(color: iconBg, shape: BoxShape.circle),
                child: Icon(icon, color: iconColor, size: 20),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      '${item[titleField] ?? ''}',
                      style: const TextStyle(
                          fontWeight: FontWeight.bold,
                          fontSize: 14,
                          color: AppPalette.onSurface),
                    ),
                    if (subtitleField != null &&
                        '${item[subtitleField] ?? ''}'.isNotEmpty)
                      Padding(
                        padding: const EdgeInsets.only(top: 2),
                        child: Text(
                          '${item[subtitleField] ?? ''}',
                          style: const TextStyle(
                              color: AppPalette.muted, fontSize: 12),
                        ),
                      ),
                    if (code.isNotEmpty)
                      Padding(
                        padding: const EdgeInsets.only(top: 4),
                        child: Container(
                          padding: const EdgeInsets.symmetric(
                              horizontal: 6, vertical: 2),
                          decoration: BoxDecoration(
                            color: AppPalette.mutedSoft,
                            borderRadius: BorderRadius.circular(4),
                          ),
                          child: Text(
                            code,
                            style: const TextStyle(
                                fontSize: 10,
                                fontFamily: 'monospace',
                                color: AppPalette.muted),
                          ),
                        ),
                      ),
                    if (currency.isNotEmpty)
                      Padding(
                        padding: const EdgeInsets.only(top: 4),
                        child: Text(
                          'العملة: ${currencyLabel(currency)}',
                          style: const TextStyle(
                              color: AppPalette.muted, fontSize: 11),
                        ),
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
              mainAxisAlignment: MainAxisAlignment.end,
              children: [
                TextButton.icon(
                  onPressed: onEdit,
                  icon: const Icon(Icons.edit_outlined, size: 16),
                  label: const Text('تعديل', style: TextStyle(fontSize: 12)),
                ),
                TextButton.icon(
                  onPressed: onDelete,
                  icon: const Icon(Icons.delete_outline,
                      size: 16, color: AppPalette.destructive),
                  label: const Text('حذف',
                      style: TextStyle(
                          fontSize: 12, color: AppPalette.destructive)),
                ),
              ],
            ),
          ],
        ],
      ),
    );
  }
}
