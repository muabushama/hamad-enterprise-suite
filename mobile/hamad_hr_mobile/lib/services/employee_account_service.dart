import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:hamad_hr_mobile/firebase_options.dart';
import 'package:hamad_hr_mobile/firebase_runtime_config.dart';
import 'package:hamad_hr_mobile/models/app_user.dart';

/// إنشاء/إدارة حسابات HR والموظفين عبر تطبيق Firebase ثانٍ
/// حتى لا تتأثر جلسة المستخدم الحالي.
class EmployeeAccountService {
  static const String secondaryAppName = 'AuthRegister';

  static Future<void> ensureSecondaryFirebase() async {
    final opts = FirebaseRuntimeConfig.androidOptions ??
        DefaultFirebaseOptions.currentPlatform;
    try {
      await Firebase.initializeApp(
        name: secondaryAppName,
        options: opts,
      );
    } on FirebaseException catch (e) {
      if (e.code == 'duplicate-app') return;
      rethrow;
    }
  }

  static FirebaseAuth get _secondaryAuth =>
      FirebaseAuth.instanceFor(app: Firebase.app(secondaryAppName));

  // ──────────────────────────────────────────────────────────────────
  //                   إنشاء حساب موظف عادي
  // ──────────────────────────────────────────────────────────────────
  Future<String?> createEmployeeWithAuth({
    required String email,
    required String password,
    required String displayName,
    required String department,
    required String position,
    String phone = '',
    String salary = '',
    String? shiftId,
    String? shiftName,
    Map<String, dynamic> extraEmployeeData = const {},
  }) async {
    if (password.length < 6) {
      return 'كلمة المرور يجب أن تكون 6 أحرف على الأقل.';
    }
    await ensureSecondaryFirebase();
    UserCredential cred;
    try {
      cred = await _secondaryAuth.createUserWithEmailAndPassword(
        email: email.trim(),
        password: password,
      );
    } on FirebaseAuthException catch (e) {
      if (e.code == 'email-already-in-use') {
        return 'البريد مستخدم مسبقاً في Authentication.';
      }
      return e.message ?? e.code;
    }
    final uid = cred.user!.uid;
    try {
      final empRef = FirebaseFirestore.instance.collection('employees').doc();
      await empRef.set({
        'name': displayName,
        'department': department,
        'position': position,
        'phone': phone,
        'salary': salary,
        'status': 'active',
        'loginEmail': email.trim(),
        'loginPassword': password,
        if (shiftId != null && shiftId.isNotEmpty) 'shiftId': shiftId,
        if (shiftName != null && shiftName.isNotEmpty) 'shiftName': shiftName,
        ...extraEmployeeData,
        'createdAt': FieldValue.serverTimestamp(),
      });
      await FirebaseFirestore.instance.collection('users').doc(uid).set({
        'email': email.trim(),
        'displayName': displayName,
        'role': 'employee',
        'employeeId': empRef.id,
        'createdAt': FieldValue.serverTimestamp(),
      });
    } catch (e) {
      try {
        await cred.user?.delete();
      } catch (_) {}
      await _secondaryAuth.signOut();
      return e.toString();
    }
    await _secondaryAuth.signOut();
    return null;
  }

  // ──────────────────────────────────────────────────────────────────
  //                   إنشاء حساب موارد بشرية (HR)
  // ──────────────────────────────────────────────────────────────────
  Future<String?> createHrAccount({
    required String email,
    required String password,
    required String displayName,
    required Map<String, bool> permissions,
  }) async {
    if (password.length < 6) {
      return 'كلمة المرور يجب أن تكون 6 أحرف على الأقل.';
    }
    if (displayName.trim().isEmpty) {
      return 'أدخل اسماً للحساب.';
    }
    await ensureSecondaryFirebase();
    UserCredential cred;
    try {
      cred = await _secondaryAuth.createUserWithEmailAndPassword(
        email: email.trim(),
        password: password,
      );
    } on FirebaseAuthException catch (e) {
      if (e.code == 'email-already-in-use') {
        return 'البريد مستخدم مسبقاً في Authentication.';
      }
      return e.message ?? e.code;
    }
    final uid = cred.user!.uid;
    try {
      // مستند users بدور hr + خريطة الصلاحيات.
      await FirebaseFirestore.instance.collection('users').doc(uid).set({
        'email': email.trim(),
        'displayName': displayName.trim(),
        'role': 'hr',
        'permissions': permissions,
        'createdAt': FieldValue.serverTimestamp(),
      });
      // مستند مرآة في hr_staff لعرضه في قائمة الإدارة.
      await FirebaseFirestore.instance.collection('hr_staff').doc(uid).set({
        'name': displayName.trim(),
        'loginEmail': email.trim(),
        'permissions': permissions,
        'createdAt': FieldValue.serverTimestamp(),
      });
    } catch (e) {
      try {
        await cred.user?.delete();
      } catch (_) {}
      await _secondaryAuth.signOut();
      return e.toString();
    }
    await _secondaryAuth.signOut();
    return null;
  }

  /// تحديث صلاحيات حساب HR موجود.
  Future<String?> updateHrPermissions({
    required String uid,
    required Map<String, bool> permissions,
  }) async {
    try {
      final db = FirebaseFirestore.instance;
      await db.collection('users').doc(uid).set({
        'permissions': permissions,
        'updatedAt': FieldValue.serverTimestamp(),
      }, SetOptions(merge: true));
      await db.collection('hr_staff').doc(uid).set({
        'permissions': permissions,
        'updatedAt': FieldValue.serverTimestamp(),
      }, SetOptions(merge: true));
      return null;
    } catch (e) {
      return e.toString();
    }
  }

  /// تعطيل/تفعيل حساب HR (لا يحذف من Auth — يحتاج صلاحيات Cloud Functions).
  /// نكتفي بحذف مستندي users و hr_staff فيُمنع الدخول للنظام.
  Future<String?> revokeHrAccount(String uid) async {
    try {
      final db = FirebaseFirestore.instance;
      await db.collection('users').doc(uid).delete();
      await db.collection('hr_staff').doc(uid).delete();
      return null;
    } catch (e) {
      return e.toString();
    }
  }

  /// stream لقائمة حسابات HR المعتمدة.
  static Stream<List<UserProfile>> hrAccountsStream() {
    return FirebaseFirestore.instance
        .collection('users')
        .where('role', isEqualTo: 'hr')
        .snapshots()
        .map((s) {
      final list = s.docs
          .map((d) =>
              UserProfile.fromFirestore(d.data(), d.id, d.data()['email']))
          .toList();
      list.sort((a, b) => a.displayName.compareTo(b.displayName));
      return list;
    });
  }

  /// تفعيل/إنشاء حساب دخول لموظف موجود مسبقاً.
  Future<String?> provisionLoginForExistingEmployee({
    required String employeeId,
    required String email,
    required String password,
    required String displayName,
  }) async {
    if (password.length < 6) {
      return 'كلمة المرور يجب أن تكون 6 أحرف على الأقل.';
    }
    await ensureSecondaryFirebase();
    try {
      final cred = await _secondaryAuth.createUserWithEmailAndPassword(
        email: email.trim(),
        password: password,
      );
      await FirebaseFirestore.instance.collection('users').doc(cred.user!.uid).set({
        'email': email.trim(),
        'displayName': displayName.trim(),
        'role': 'employee',
        'employeeId': employeeId,
        'createdAt': FieldValue.serverTimestamp(),
      }, SetOptions(merge: true));
      await FirebaseFirestore.instance.collection('employees').doc(employeeId).set({
        'loginEmail': email.trim(),
        'loginPassword': password,
        'updatedAt': FieldValue.serverTimestamp(),
      }, SetOptions(merge: true));
      await _secondaryAuth.signOut();
      return null;
    } on FirebaseAuthException catch (e) {
      if (e.code == 'email-already-in-use') {
        return 'البريد مستخدم مسبقاً في Authentication.';
      }
      return e.message ?? e.code;
    } catch (e) {
      return e.toString();
    }
  }
}
