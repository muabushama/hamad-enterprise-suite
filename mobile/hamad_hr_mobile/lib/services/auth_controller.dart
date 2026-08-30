import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/foundation.dart';
import 'package:hamad_hr_mobile/constants/system_credentials.dart';
import 'package:hamad_hr_mobile/models/app_user.dart';
import 'package:hamad_hr_mobile/services/admin_bootstrap_service.dart';

class AuthController extends ChangeNotifier {
  AuthController() {
    FirebaseAuth.instance.authStateChanges().listen(_onAuth);
  }

  User? user;
  UserProfile? profile;
  bool profileLoading = false;
  String? lastError;

  Future<void> _onAuth(User? u) async {
    user = u;
    if (u == null) {
      profile = null;
      profileLoading = false;
      notifyListeners();
      return;
    }
    profileLoading = true;
    notifyListeners();
    try {
      // تجهيز تلقائي لحساب الأدمن الرسمي (يُنشئ مستند users إن لم يكن موجوداً).
      await AdminBootstrapService.autoEnsureCurrentUserAdmin();

      final snap = await FirebaseFirestore.instance
          .collection('users')
          .doc(u.uid)
          .get();
      if (snap.exists && snap.data() != null) {
        profile = UserProfile.fromFirestore(snap.data()!, u.uid, u.email);
      } else {
        // للموظفين الجدد: يُنشأ مستند users افتراضياً عند إنشاء حسابهم من الإعدادات.
        // هنا فقط fallback عرضي بدور موظف بدون employeeId.
        profile = UserProfile(
          uid: u.uid,
          email: u.email ?? '',
          role: UserRole.employee,
          displayName: u.displayName ?? u.email ?? '',
        );
      }
      await _autoProvisionMonthlyPayroll(profile!);
    } catch (e) {
      lastError = e.toString();
      profile = null;
    } finally {
      profileLoading = false;
      notifyListeners();
    }
  }

  String _mapAuthError(FirebaseAuthException e) {
    final msg = (e.message ?? '').toLowerCase();
    if (msg.contains('api key') && msg.contains('valid')) {
      return 'مفتاح Firebase غير صالح: حدّث ملف android/app/google-services.json أو نفّذ flutterfire configure ثم أعد بناء التطبيق.';
    }
    switch (e.code) {
      case 'user-not-found':
        return 'لا يوجد مستخدم بهذا البريد. تأكد من البريد أو اتصل بالمدير.';
      case 'wrong-password':
      case 'invalid-credential':
        return 'البريد أو كلمة المرور غير صحيحة.';
      case 'invalid-email':
        return 'صيغة البريد غير صحيحة.';
      case 'user-disabled':
        return 'تم تعطيل هذا الحساب من قِبَل المدير.';
      case 'too-many-requests':
        return 'محاولات كثيرة. حاول مرة أخرى بعد قليل.';
      case 'network-request-failed':
        return 'لا يوجد اتصال بالإنترنت. تحقق من الشبكة وحاول مجدداً.';
      default:
        return e.message ?? 'تعذر تسجيل الدخول.';
    }
  }

  Future<String?> signIn(String email, String password) async {
    lastError = null;
    notifyListeners();
    final cleanEmail = email.trim();
    try {
      // محاولة الدخول العادية أولاً.
      try {
        await FirebaseAuth.instance.signInWithEmailAndPassword(
          email: cleanEmail,
          password: password,
        );
        return null;
      } on FirebaseAuthException catch (e) {
        // إذا كان البريد هو بريد المدير الرسمي وكلمة المرور المتوقعة وغير موجود في Auth،
        // نُنشئ الحساب تلقائياً (تجهيز أول دخول).
        final isOwnerAttempt =
            cleanEmail.toLowerCase() == kOwnerAdminEmail.toLowerCase() &&
                password == kOwnerAdminPassword;
        final notFound = e.code == 'user-not-found' ||
            e.code == 'invalid-credential' ||
            e.code == 'wrong-password';
        if (isOwnerAttempt && notFound) {
          try {
            await FirebaseAuth.instance.createUserWithEmailAndPassword(
              email: cleanEmail,
              password: password,
            );
            return null;
          } on FirebaseAuthException catch (e2) {
            lastError = _mapAuthError(e2);
            notifyListeners();
            return lastError;
          }
        }

        // إصلاح حسابات الموظفين القديمة: إذا كان الموظف موجوداً في employees
        // ببريد/كلمة مرور الدخول لكن بدون حساب Auth، ننشئ حسابه تلقائياً ثم نسجّل دخوله.
        if (notFound) {
          final empQuery = await FirebaseFirestore.instance
              .collection('employees')
              .where('loginEmail', isEqualTo: cleanEmail)
              .limit(1)
              .get();
          if (empQuery.docs.isNotEmpty) {
            final emp = empQuery.docs.first;
            final data = emp.data();
            final storedPwd = '${data['loginPassword'] ?? ''}';
            if (storedPwd.isNotEmpty && storedPwd == password) {
              try {
                final created = await FirebaseAuth.instance
                    .createUserWithEmailAndPassword(
                  email: cleanEmail,
                  password: password,
                );
                await FirebaseFirestore.instance
                    .collection('users')
                    .doc(created.user!.uid)
                    .set({
                  'email': cleanEmail,
                  'displayName': '${data['name'] ?? cleanEmail}',
                  'role': 'employee',
                  'employeeId': emp.id,
                  'createdAt': FieldValue.serverTimestamp(),
                }, SetOptions(merge: true));
                await FirebaseAuth.instance.signOut();
                await FirebaseAuth.instance.signInWithEmailAndPassword(
                  email: cleanEmail,
                  password: password,
                );
                return null;
              } on FirebaseAuthException catch (_) {
                // لو حصل تعارض نكمل لمسار الخطأ الأصلي.
              }
            }
          }
        }
        rethrow;
      }
    } on FirebaseAuthException catch (e) {
      lastError = _mapAuthError(e);
      notifyListeners();
      return lastError;
    } catch (e) {
      final s = e.toString().toLowerCase();
      if (s.contains('api key') && s.contains('valid')) {
        lastError = 'مفتاح Firebase غير صالح: تحقق من إعدادات المشروع وأعد البناء.';
      } else {
        lastError = e.toString();
      }
      notifyListeners();
      return lastError;
    }
  }

  Future<void> signOut() => FirebaseAuth.instance.signOut();

  Future<void> _autoProvisionMonthlyPayroll(UserProfile p) async {
    // تشغيل تلقائي يوم 1 من كل شهر لإنشاء بند راتب شهري.
    if (DateTime.now().day != 1) return;
    if (!(p.isAdmin || p.isHr || p.isEmployee)) return;
    final db = FirebaseFirestore.instance;
    final month =
        '${DateTime.now().year}-${DateTime.now().month.toString().padLeft(2, '0')}';
    final emps = await db.collection('employees').limit(500).get();
    for (final emp in emps.docs) {
      final data = emp.data();
      final salary = '${data['salary'] ?? ''}'.trim();
      if (salary.isEmpty) continue;
      final exists = await db
          .collection('payroll_lines')
          .where('employeeId', isEqualTo: emp.id)
          .where('month', isEqualTo: month)
          .limit(1)
          .get();
      if (exists.docs.isNotEmpty) continue;
      await db.collection('payroll_lines').add({
        'employeeId': emp.id,
        'employeeName': '${data['name'] ?? ''}',
        'month': month,
        'amount': salary,
        'currency': 'EGP',
        'baseSalary': salary,
        'allowances': '0',
        'incentives': '0',
        'deductions': '0',
        'netAmount': salary,
        'status': 'active',
        'notes': 'إضافة تلقائية بداية الشهر',
        'createdAt': FieldValue.serverTimestamp(),
      });
    }
  }
}
