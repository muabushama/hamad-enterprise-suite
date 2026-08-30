import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:hamad_hr_mobile/constants/system_credentials.dart';

/// تجهيز حساب المدير العام تلقائياً عند أول دخول ناجح.
/// إذا تم تسجيل الدخول ببريد المدير الرسمي ولم يكن له مستند users/{uid}
/// يتم إنشاء المستند بدور admin تلقائياً.
class AdminBootstrapService {
  AdminBootstrapService({FirebaseAuth? auth, FirebaseFirestore? firestore})
      : _auth = auth ?? FirebaseAuth.instance,
        _db = firestore ?? FirebaseFirestore.instance;

  final FirebaseAuth _auth;
  final FirebaseFirestore _db;

  /// محاولة تسجيل الدخول لحساب المدير، وإن لم يكن موجوداً يتم إنشاؤه.
  /// تُستخدَم من شاشة تسجيل الدخول كـ "تجهيز" أوّلي صامت إذا أراد الأدمن.
  Future<String?> ensureOwnerAdmin() async {
    try {
      UserCredential cred;
      try {
        cred = await _auth.signInWithEmailAndPassword(
          email: kOwnerAdminEmail,
          password: kOwnerAdminPassword,
        );
      } on FirebaseAuthException catch (e) {
        if (e.code == 'user-not-found' ||
            e.code == 'wrong-password' ||
            e.code == 'invalid-credential') {
          cred = await _auth.createUserWithEmailAndPassword(
            email: kOwnerAdminEmail,
            password: kOwnerAdminPassword,
          );
        } else if (e.code == 'email-already-in-use') {
          return 'حساب المدير موجود لكن كلمة المرور مختلفة. صحّحها من Firebase Console أو سجّل الدخول بكلمة المرور الصحيحة.';
        } else {
          return e.message ?? e.code;
        }
      }
      final uid = cred.user!.uid;
      await _db.collection('users').doc(uid).set({
        'email': kOwnerAdminEmail,
        'displayName': kOwnerAdminDisplayName,
        'role': 'admin',
        'createdAt': FieldValue.serverTimestamp(),
      }, SetOptions(merge: true));
      await _auth.signOut();
      return null;
    } catch (e) {
      return e.toString();
    }
  }

  /// يُستدعى بعد كل تسجيل دخول ناجح: إذا كان المستخدم هو الأدمن الرسمي
  /// وليس له مستند users يتم إنشاؤه تلقائياً (الأدمن لا يحتاج تجهيز يدوي).
  static Future<void> autoEnsureCurrentUserAdmin() async {
    final user = FirebaseAuth.instance.currentUser;
    if (user == null) return;
    final email = (user.email ?? '').toLowerCase();
    if (email != kOwnerAdminEmail.toLowerCase()) return;
    final ref = FirebaseFirestore.instance.collection('users').doc(user.uid);
    final snap = await ref.get();
    if (snap.exists && (snap.data() ?? const {})['role'] == 'admin') return;
    await ref.set({
      'email': kOwnerAdminEmail,
      'displayName': kOwnerAdminDisplayName,
      'role': 'admin',
      'createdAt': FieldValue.serverTimestamp(),
    }, SetOptions(merge: true));
  }
}
