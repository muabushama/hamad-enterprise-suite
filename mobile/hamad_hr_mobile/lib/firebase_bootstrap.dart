import 'dart:convert';

import 'package:firebase_core/firebase_core.dart';
import 'package:flutter/services.dart';
import 'package:hamad_hr_mobile/firebase_options.dart';

const _assetPath = 'assets/firebase/android.firebase.json';

/// يُحمّل [assets/firebase/android.firebase.json] إن وُجد؛ وإلا يستخدم [DefaultFirebaseOptions.android].
class FirebaseBootstrap {
  static bool isInvalidOptions(FirebaseOptions o) {
    final key = o.apiKey.trim().toLowerCase();
    if (key.isEmpty) return true;
    if (key.contains('replaceme')) return true;
    if (key.contains('paste_')) return true;
    if (o.appId.contains('abcdef0123456789abcd')) return true;
    return false;
  }

  static FirebaseOptions? _parseOptions(String raw) {
    final dynamic decoded = jsonDecode(raw);
    if (decoded is! Map<String, dynamic>) return null;
    final apiKey = decoded['apiKey'] as String?;
    final appId = decoded['appId'] as String?;
    final messagingSenderId = decoded['messagingSenderId'] as String?;
    final projectId = decoded['projectId'] as String?;
    if (apiKey == null || appId == null || messagingSenderId == null || projectId == null) {
      return null;
    }
    final storageBucket = decoded['storageBucket'] as String? ?? '$projectId.appspot.com';
    return FirebaseOptions(
      apiKey: apiKey,
      appId: appId,
      messagingSenderId: messagingSenderId,
      projectId: projectId,
      storageBucket: storageBucket,
    );
  }

  static Future<FirebaseOptions> resolveAndroidOptions() async {
    try {
      final raw = await rootBundle.loadString(_assetPath);
      final fromAsset = _parseOptions(raw);
      if (fromAsset != null && !isInvalidOptions(fromAsset)) {
        return fromAsset;
      }
    } catch (_) {
      // الملف غير موجود في الحزمة أو JSON غير صالح
    }

    final fallback = DefaultFirebaseOptions.android;
    if (!isInvalidOptions(fallback)) return fallback;

    throw StateError(
      'لم يُهيّأ Firebase: المفتاح في المشروع غير صالح. انسخ من Firebase Console → Project settings → Your apps → Android '
      'القيم إلى ملف assets/firebase/android.firebase.json (انظر android.firebase.json.example) '
      'أو شغّل flutterfire configure، واستبدل android/app/google-services.json بنفس المشروع.',
    );
  }
}
