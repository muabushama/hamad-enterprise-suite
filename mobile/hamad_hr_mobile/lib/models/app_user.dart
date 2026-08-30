import 'package:hamad_hr_mobile/constants/system_credentials.dart';

enum UserRole { admin, hr, employee }

class UserProfile {
  final String uid;
  final String email;
  final UserRole role;
  final String displayName;
  final String? employeeId;
  final String? hrStaffId;
  final Map<String, bool> permissions;

  bool get isAdmin => role == UserRole.admin;
  bool get isHr => role == UserRole.hr;
  bool get isEmployee => role == UserRole.employee;

  /// مدير أو HR (لكن لا يضمن صلاحية محددة — استعمل [can] للتأكد).
  bool get isStaff => isAdmin || isHr;

  /// HR فقط — يحتاج صلاحية موارد بشرية عامة.
  bool get canManageHr => isAdmin || isHr;

  /// التحقق من صلاحية محددة.
  /// - الأدمن لديه كل الصلاحيات افتراضياً.
  /// - الموظف ليس لديه أي صلاحية إدارية.
  /// - HR: يعتمد على [permissions[key]] (الافتراضي: مفعّل).
  bool can(String permissionKey) {
    if (isAdmin) return true;
    if (isEmployee) return false;
    return permissions[permissionKey] ?? true;
  }

  UserProfile({
    required this.uid,
    required this.email,
    required this.role,
    required this.displayName,
    this.employeeId,
    this.hrStaffId,
    Map<String, bool>? permissions,
  }) : permissions = permissions ?? const {};

  static UserRole _parseRole(String? v) {
    switch ((v ?? 'employee').toLowerCase()) {
      case 'admin':
        return UserRole.admin;
      case 'hr':
        return UserRole.hr;
      default:
        return UserRole.employee;
    }
  }

  static Map<String, bool> _parsePermissions(dynamic raw) {
    if (raw is Map) {
      final m = <String, bool>{};
      raw.forEach((k, v) {
        if (k is String && v is bool) m[k] = v;
      });
      return m;
    }
    return const {};
  }

  factory UserProfile.fromFirestore(
    Map<String, dynamic> data,
    String uid,
    String? authEmail,
  ) {
    return UserProfile(
      uid: uid,
      email: (data['email'] as String?) ?? authEmail ?? '',
      role: _parseRole(data['role'] as String?),
      displayName: (data['displayName'] as String?) ?? authEmail ?? '',
      employeeId: data['employeeId'] as String?,
      hrStaffId: data['hrStaffId'] as String?,
      permissions: _parsePermissions(data['permissions']),
    );
  }

  /// Map للحفظ في Firestore عند إنشاء حساب جديد.
  Map<String, dynamic> toCreateMap() {
    return {
      'email': email,
      'displayName': displayName,
      'role': role.name,
      if (employeeId != null) 'employeeId': employeeId,
      if (hrStaffId != null) 'hrStaffId': hrStaffId,
      if (role == UserRole.hr) 'permissions': permissions,
    };
  }

  UserProfile copyWith({
    String? displayName,
    UserRole? role,
    String? employeeId,
    String? hrStaffId,
    Map<String, bool>? permissions,
  }) {
    return UserProfile(
      uid: uid,
      email: email,
      role: role ?? this.role,
      displayName: displayName ?? this.displayName,
      employeeId: employeeId ?? this.employeeId,
      hrStaffId: hrStaffId ?? this.hrStaffId,
      permissions: permissions ?? this.permissions,
    );
  }
}

/// خريطة صلاحيات HR افتراضية: كل الصلاحيات مفعّلة.
Map<String, bool> defaultHrPermissions() {
  return {for (final k in kHrPermissionKeys) k: true};
}
