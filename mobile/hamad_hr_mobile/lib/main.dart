import 'package:firebase_core/firebase_core.dart';
import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:hamad_hr_mobile/firebase_bootstrap.dart';
import 'package:hamad_hr_mobile/firebase_runtime_config.dart';
import 'package:hamad_hr_mobile/services/app_settings_controller.dart';
import 'package:hamad_hr_mobile/services/auth_controller.dart';
import 'package:hamad_hr_mobile/services/employee_account_service.dart';
import 'package:hamad_hr_mobile/services/hr_repository.dart';
import 'package:hamad_hr_mobile/theme/app_theme.dart';
import 'package:hamad_hr_mobile/ui/auth/login_page.dart';
import 'package:hamad_hr_mobile/ui/home/main_shell.dart';
import 'package:provider/provider.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  try {
    final opts = await FirebaseBootstrap.resolveAndroidOptions();
    FirebaseRuntimeConfig.androidOptions = opts;
    await Firebase.initializeApp(options: opts);
    await EmployeeAccountService.ensureSecondaryFirebase();
  } catch (e, st) {
    debugPrint('$e\n$st');
    runApp(FirebaseSetupRequiredApp(message: e.toString()));
    return;
  }
  runApp(const HamadHrApp());
}

class HamadHrApp extends StatelessWidget {
  const HamadHrApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MultiProvider(
      providers: [
        ChangeNotifierProvider(create: (_) => AppSettingsController()),
        ChangeNotifierProvider(create: (_) => AuthController()),
        Provider(create: (_) => HrRepository()),
        Provider(create: (_) => EmployeeAccountService()),
      ],
      child: Consumer<AppSettingsController>(
        builder: (context, settings, _) {
          return MaterialApp(
            debugShowCheckedModeBanner: false,
            title: 'HR 1 Ver',
            locale: const Locale('ar'),
            supportedLocales: const [Locale('ar'), Locale('en')],
            localizationsDelegates: const [
              GlobalMaterialLocalizations.delegate,
              GlobalWidgetsLocalizations.delegate,
              GlobalCupertinoLocalizations.delegate,
            ],
            theme: AppTheme.light(),
            darkTheme: AppTheme.dark(),
            themeMode: settings.themeMode,
            builder: (context, child) {
              return Directionality(
                textDirection: TextDirection.rtl,
                child: child ?? const SizedBox.shrink(),
              );
            },
            home: const AuthGate(),
          );
        },
      ),
    );
  }
}

class AuthGate extends StatelessWidget {
  const AuthGate({super.key});

  @override
  Widget build(BuildContext context) {
    final auth = context.watch<AuthController>();
    if (auth.user == null) {
      return const LoginPage();
    }
    if (auth.profileLoading) {
      return const Scaffold(
        body: Center(child: CircularProgressIndicator()),
      );
    }
    if (auth.profile == null) {
      return Scaffold(
        body: Center(
          child: Padding(
            padding: const EdgeInsets.all(24),
            child: Text(
              auth.lastError ?? 'تعذر تحميل الملف الشخصي من Firestore.',
              textAlign: TextAlign.center,
            ),
          ),
        ),
      );
    }
    return MainShell(profile: auth.profile!);
  }
}

/// يظهر عندما لا يوجد ملف [assets/firebase/android.firebase.json] صالح ولا قيم حقيقية في [firebase_options.dart].
class FirebaseSetupRequiredApp extends StatelessWidget {
  const FirebaseSetupRequiredApp({super.key, required this.message});

  final String message;

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      debugShowCheckedModeBanner: false,
      locale: const Locale('ar'),
      supportedLocales: const [Locale('ar')],
      localizationsDelegates: const [
        GlobalMaterialLocalizations.delegate,
        GlobalWidgetsLocalizations.delegate,
        GlobalCupertinoLocalizations.delegate,
      ],
      home: Directionality(
        textDirection: TextDirection.rtl,
        child: Scaffold(
          appBar: AppBar(title: const Text('تكوين Firebase')),
          body: Padding(
            padding: const EdgeInsets.all(20),
            child: ListView(
              children: [
                const Text(
                  'مفتاح Firebase غير صالح أو غير مكتمل. أضف ملف الإعدادات ثم أعد بناء التطبيق.',
                  style: TextStyle(fontSize: 16, fontWeight: FontWeight.w600),
                ),
                const SizedBox(height: 16),
                SelectableText(
                  '1) من Firebase Console: Project settings → تطبيق Android (نفس package: com.hamadenterprisesuite.hamad_hr_mobile) → نزّل google-services.json وضعه في android/app/\n'
                  '2) انسخ القيم الخمس (apiKey, appId, messagingSenderId, projectId, storageBucket) إلى ملف:\n'
                  '   mobile/hamad_hr_mobile/assets/firebase/android.firebase.json\n'
                  '   (يمكنك نسخ android.firebase.json.example وتعبئته)\n'
                  '3) أو شغّل: flutterfire configure داخل مجلد hamad_hr_mobile لتحديث firebase_options.dart\n'
                  '4) flutter build apk --release',
                ),
                const SizedBox(height: 20),
                Text('التفاصيل التقنية:', style: Theme.of(context).textTheme.titleSmall),
                const SizedBox(height: 8),
                SelectableText(message, style: const TextStyle(fontSize: 12)),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
