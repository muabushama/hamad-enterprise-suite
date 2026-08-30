import 'package:flutter/material.dart';

Color _hsl(double h, double s, double l) {
  return HSLColor.fromAHSL(1, h, s, l).toColor();
}

/// نظام ألوان مطابق 1:1 لتصميم Figma Make
/// المصدر: لقطات الشاشة المرفقة من المستخدم.
abstract final class AppPalette {
  // Brand
  static const Color primary = Color(0xFF1A2C4E); // navy داكن
  static const Color primaryFg = Colors.white;
  static const Color secondary = Color(0xFF2563EB); // azure للأزرار الثانوية
  static const Color accent = Color(0xFF3B82F6);

  // Neutrals
  static const Color surface = Color(0xFFF7F8FA); // خلفية الصفحات
  static const Color surfaceCard = Colors.white;
  static const Color onSurface = Color(0xFF111827);
  static const Color border = Color(0xFFE5E7EB);
  static const Color borderSoft = Color(0xFFF1F2F4);
  static const Color muted = Color(0xFF6B7280);
  static const Color mutedSoft = Color(0xFFF3F4F6);

  // Semantic
  static const Color destructive = Color(0xFFDC2626);
  static const Color destructiveBg = Color(0xFFFEF2F2);

  static const Color success = Color(0xFF16A34A);
  static const Color successBg = Color(0xFFF0FDF4);
  static const Color successSoft = Color(0xFFDCFCE7);

  static const Color warning = Color(0xFFD97706);
  static const Color warningBg = Color(0xFFFFFBEB);
  static const Color warningSoft = Color(0xFFFEF3C7);

  static const Color info = Color(0xFF0284C7);
  static const Color infoBg = Color(0xFFF0F9FF);

  static const Color purple = Color(0xFF8B5CF6);
  static const Color purpleBg = Color(0xFFF5F3FF);
  static const Color purpleSoft = Color(0xFFEDE9FE);

  static const Color pink = Color(0xFFEC4899);
  static const Color pinkBg = Color(0xFFFDF2F8);

  /// 6 ألوان للأفاتار (دائرة + حرف أبيض).
  static const List<Color> avatarPalette = [
    Color(0xFF1A2C4E), // navy
    Color(0xFF2563EB), // blue
    Color(0xFF16A34A), // green
    Color(0xFFD97706), // amber
    Color(0xFF8B5CF6), // purple
    Color(0xFFEC4899), // pink
  ];

  /// خلفيات لطيفة (tint) لبطاقات الإحصائيات.
  static const Color tintGreen = Color(0xFFE7F8EE);
  static const Color tintBlue = Color(0xFFEAF2FF);
  static const Color tintOrange = Color(0xFFFFF1E0);
  static const Color tintPurple = Color(0xFFF1ECFE);
  static const Color tintRed = Color(0xFFFDECEC);
  static const Color tintPink = Color(0xFFFDECF4);
  static const Color tintCyan = Color(0xFFE0F2FE);

  /// تدرّج خلفية صفحة الدخول.
  static List<Color> loginGradient(bool dark) {
    if (dark) {
      return [
        const Color(0xFF0F172A),
        const Color(0xFF1E293B),
        const Color(0xFF0B1220),
      ];
    }
    return [
      const Color(0xFF1A2C4E),
      const Color(0xFF2563EB),
      Colors.white,
    ];
  }
}

abstract final class AppTheme {
  static ThemeData light() {
    const primary = AppPalette.primary;
    const surface = AppPalette.surface;
    const onSurface = AppPalette.onSurface;
    const border = AppPalette.border;
    const destructive = AppPalette.destructive;

    final scheme = ColorScheme.fromSeed(
      seedColor: primary,
      brightness: Brightness.light,
      primary: primary,
      onPrimary: Colors.white,
      secondary: AppPalette.secondary,
      onSecondary: Colors.white,
      surface: AppPalette.surfaceCard,
      onSurface: onSurface,
      error: destructive,
      outline: border,
    );

    return ThemeData(
      useMaterial3: true,
      colorScheme: scheme,
      scaffoldBackgroundColor: surface,
      cardTheme: CardThemeData(
        elevation: 0,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(12),
          side: const BorderSide(color: border),
        ),
        color: Colors.white,
        margin: EdgeInsets.zero,
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: Colors.white,
        border: OutlineInputBorder(borderRadius: BorderRadius.circular(8)),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(8),
          borderSide: const BorderSide(color: border),
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(8),
          borderSide: const BorderSide(color: primary, width: 1.6),
        ),
        contentPadding:
            const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
        labelStyle: const TextStyle(color: AppPalette.muted),
        hintStyle: const TextStyle(color: AppPalette.muted),
      ),
      filledButtonTheme: FilledButtonThemeData(
        style: FilledButton.styleFrom(
          padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 14),
          shape:
              RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
          backgroundColor: primary,
          foregroundColor: Colors.white,
        ),
      ),
      outlinedButtonTheme: OutlinedButtonThemeData(
        style: OutlinedButton.styleFrom(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
          shape:
              RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
          side: const BorderSide(color: border),
          foregroundColor: primary,
        ),
      ),
      textButtonTheme: TextButtonThemeData(
        style: TextButton.styleFrom(foregroundColor: primary),
      ),
      appBarTheme: AppBarTheme(
        centerTitle: true,
        elevation: 0,
        backgroundColor: Colors.white,
        foregroundColor: onSurface,
        surfaceTintColor: Colors.transparent,
        shadowColor: Colors.black.withValues(alpha: 0.05),
        scrolledUnderElevation: 1,
        titleTextStyle: const TextStyle(
          color: onSurface,
          fontSize: 17,
          fontWeight: FontWeight.bold,
        ),
        iconTheme: const IconThemeData(color: onSurface, size: 22),
      ),
      chipTheme: ChipThemeData(
        backgroundColor: AppPalette.mutedSoft,
        labelStyle: const TextStyle(color: onSurface, fontSize: 11),
        side: BorderSide.none,
        shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(20)),
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 0),
      ),
      floatingActionButtonTheme: const FloatingActionButtonThemeData(
        backgroundColor: primary,
        foregroundColor: Colors.white,
        elevation: 4,
      ),
      dividerColor: border,
      dividerTheme: const DividerThemeData(
        color: border,
        thickness: 1,
        space: 1,
      ),
      tabBarTheme: TabBarThemeData(
        indicatorColor: primary,
        labelColor: primary,
        unselectedLabelColor: AppPalette.muted,
        indicatorSize: TabBarIndicatorSize.tab,
      ),
      bottomNavigationBarTheme: const BottomNavigationBarThemeData(
        backgroundColor: Colors.white,
        selectedItemColor: primary,
        unselectedItemColor: AppPalette.muted,
        type: BottomNavigationBarType.fixed,
        showUnselectedLabels: true,
        elevation: 8,
        selectedLabelStyle:
            TextStyle(fontSize: 11, fontWeight: FontWeight.w600),
        unselectedLabelStyle: TextStyle(fontSize: 11),
      ),
      listTileTheme: const ListTileThemeData(
        contentPadding: EdgeInsets.symmetric(horizontal: 16, vertical: 4),
        iconColor: AppPalette.muted,
      ),
    );
  }

  static ThemeData dark() {
    final bg = _hsl(220, 0.45, 0.08);
    final fg = Colors.white;
    final card = _hsl(220, 0.40, 0.11);
    final border = _hsl(220, 0.40, 0.20);

    final scheme = ColorScheme.fromSeed(
      seedColor: const Color(0xFF3B82F6),
      brightness: Brightness.dark,
      primary: const Color(0xFF3B82F6),
      onPrimary: Colors.white,
      surface: card,
      onSurface: fg,
      outline: border,
    );

    return ThemeData(
      useMaterial3: true,
      colorScheme: scheme,
      scaffoldBackgroundColor: bg,
      cardTheme: CardThemeData(
        elevation: 0,
        color: card,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(12),
          side: BorderSide(color: border),
        ),
        margin: EdgeInsets.zero,
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: card,
        border: OutlineInputBorder(borderRadius: BorderRadius.circular(8)),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(8),
          borderSide: BorderSide(color: border),
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(8),
          borderSide: const BorderSide(color: Colors.white70, width: 1.6),
        ),
        contentPadding:
            const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
      ),
      appBarTheme: AppBarTheme(
        centerTitle: true,
        elevation: 0,
        backgroundColor: card,
        foregroundColor: fg,
        surfaceTintColor: Colors.transparent,
      ),
      dividerColor: border,
      bottomNavigationBarTheme: BottomNavigationBarThemeData(
        backgroundColor: card,
        selectedItemColor: scheme.primary,
        unselectedItemColor: Colors.white60,
        type: BottomNavigationBarType.fixed,
        showUnselectedLabels: true,
      ),
    );
  }

  static Color sidebarBackground(bool dark) =>
      dark ? const Color(0xFF0F172A) : AppPalette.primary;

  static Color sidebarForeground(bool dark) =>
      dark ? const Color(0xFFE2E8F0) : const Color(0xFFE5E7EB);

  static Color sidebarSelectedTile(bool dark) =>
      dark ? const Color(0xFF1E293B) : const Color(0xFF0F1E3A);
}
