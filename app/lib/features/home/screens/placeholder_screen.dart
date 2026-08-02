import 'package:flutter/material.dart';
import 'package:app/core/theme.dart';

class PlaceholderScreen extends StatelessWidget {
  final String title;
  final IconData icon;

  const PlaceholderScreen({super.key, required this.title, required this.icon});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppTheme.slateBg,
      appBar: AppBar(
        backgroundColor: AppTheme.slateBg,
        foregroundColor: AppTheme.slateText,
        elevation: 0,
        centerTitle: true,
        title: Text(title, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700)),
      ),
      body: Center(
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Container(
              padding: const EdgeInsets.all(24),
              decoration: BoxDecoration(
                color: AppTheme.primarySoft,
                shape: BoxShape.circle,
              ),
              child: Icon(icon, size: 48, color: AppTheme.primary),
            ),
            const SizedBox(height: 24),
            Text(
              'Coming Soon',
              style: TextStyle(fontSize: 20, fontWeight: FontWeight.w800, color: AppTheme.slateText),
            ),
            const SizedBox(height: 8),
            Text(
              'The $title feature is currently under development.',
              style: TextStyle(fontSize: 14, color: AppTheme.slateMuted),
              textAlign: TextAlign.center,
            ),
          ],
        ),
      ),
    );
  }
}
