import 'package:flutter/material.dart';

class AppTheme {
  // ── Silicon University brand navy (app bar, drawer, gradients)
  static const Color primaryBlue = Color(0xFF002D62);

  // ── Design-spec Electric Blue (buttons, links, active states — matches design.html #2F5BFF)
  static const Color primary = Color(0xFF2F5BFF);
  static const Color primaryHover = Color(0xFF234AE6);
  static const Color primarySoft = Color(0xFFEEF3FF);
  static const Color primaryDisabled = Color(0xFFA9BCFF);

  // ── Semantic colours
  static const Color success = Color(0xFF22C55E);
  static const Color successBg = Color(0xFFDCFCE7);
  static const Color successText = Color(0xFF15803D);
  static const Color warning = Color(0xFFF59E0B);
  static const Color warningBg = Color(0xFFFEF3C7);
  static const Color warningText = Color(0xFFB45309);
  static const Color danger = Color(0xFFEF4444);
  static const Color dangerBg = Color(0xFFFEE2E2);
  static const Color info = Color(0xFF06B6D4);
  static const Color purple = Color(0xFF8B5CF6);
  static const Color purpleBg = Color(0xFFEDE9FE);
  static const Color purpleText = Color(0xFF6D28D9);

  // ── Surface / Neutral Slate
  static const Color slateBg = Color(0xFFFFFFFF);
  static const Color slateSurface = Color(0xFFF8FAFC);
  static const Color slateSurfaceElevated = Color(0xFFF1F5F9);
  static const Color hairline = Color(0xFFE2E8F0);
  static const Color borderStrong = Color(0xFFCBD5E1);
  static const Color slateText = Color(0xFF0F172A);          // --heading
  static const Color slateBody = Color(0xFF1E293B);           // --body
  static const Color slateTextSecondary = Color(0xFF475569);  // --secondary
  static const Color slateMuted = Color(0xFF64748B);          // --muted
  static const Color slateDisabled = Color(0xFF94A3B8);       // --disabled

  static ThemeData get lightTheme {
    return ThemeData(
      primaryColor: primary,
      colorScheme: const ColorScheme.light(
        primary: primary,
        onPrimary: Colors.white,
        secondary: primaryBlue,
        surface: slateSurface,
        error: danger,
      ),
      scaffoldBackgroundColor: slateSurface,
      appBarTheme: const AppBarTheme(
        backgroundColor: primaryBlue, // Keep SU navy for app bar
        foregroundColor: Colors.white,
        elevation: 0,
        centerTitle: true,
      ),
      textTheme: const TextTheme(
        headlineLarge: TextStyle(fontSize: 22, fontWeight: FontWeight.w800, color: slateText),
        headlineMedium: TextStyle(fontSize: 19, fontWeight: FontWeight.w800, color: slateText),
        titleLarge: TextStyle(fontSize: 16, fontWeight: FontWeight.w700, color: slateText),
        titleMedium: TextStyle(fontSize: 14, fontWeight: FontWeight.w700, color: slateText),
        bodyLarge: TextStyle(fontSize: 14, fontWeight: FontWeight.w400, color: slateBody),
        bodyMedium: TextStyle(fontSize: 13, fontWeight: FontWeight.w400, color: slateTextSecondary),
        bodySmall: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w500, color: slateTextSecondary),
        labelSmall: TextStyle(fontSize: 10, fontWeight: FontWeight.w700, color: slateMuted),
      ),
      cardTheme: const CardThemeData(
        color: Colors.white,
        elevation: 0,
        margin: EdgeInsets.symmetric(vertical: 8, horizontal: 16),
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.all(Radius.circular(14)),
          side: BorderSide(color: hairline, width: 1),
        ),
      ),
      elevatedButtonTheme: ElevatedButtonThemeData(
        style: ElevatedButton.styleFrom(
          backgroundColor: primary,       // Electric blue per design
          foregroundColor: Colors.white,
          minimumSize: const Size.fromHeight(50),
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
          textStyle: const TextStyle(fontSize: 14, fontWeight: FontWeight.w700),
          elevation: 0,
        ),
      ),
      outlinedButtonTheme: OutlinedButtonThemeData(
        style: OutlinedButton.styleFrom(
          foregroundColor: primary,
          minimumSize: const Size.fromHeight(50),
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
          side: const BorderSide(color: primary, width: 1.5),
          textStyle: const TextStyle(fontSize: 13, fontWeight: FontWeight.w700),
        ),
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: slateSurface,
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(10),
          borderSide: const BorderSide(color: borderStrong),
        ),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(10),
          borderSide: const BorderSide(color: borderStrong),
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(10),
          borderSide: const BorderSide(color: primary, width: 2),
        ),
      ),
    );
  }
}
