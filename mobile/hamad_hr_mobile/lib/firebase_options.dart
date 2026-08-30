// مزامن مع android/app/google-services.json (مشروع gmarek-9b851).
// يمكن إعادة توليده بـ: flutterfire configure
import 'package:firebase_core/firebase_core.dart' show FirebaseOptions;
import 'package:flutter/foundation.dart' show defaultTargetPlatform, TargetPlatform;

class DefaultFirebaseOptions {
  static FirebaseOptions get currentPlatform {
    if (defaultTargetPlatform != TargetPlatform.android) {
      throw UnsupportedError(
        'هذا البناء يستهدف Android APK. أضف منصات أخرى عبر flutterfire configure.',
      );
    }
    return android;
  }

  static const FirebaseOptions android = FirebaseOptions(
    apiKey: 'AIzaSyCO6s3uc2G8-LN7d8Oy_D5vXS19SmOeDzs',
    appId: '1:922460482140:android:6ff25ee5b660d8072d1499',
    messagingSenderId: '922460482140',
    projectId: 'gmarek-9b851',
    storageBucket: 'gmarek-9b851.firebasestorage.app',
  );
}
