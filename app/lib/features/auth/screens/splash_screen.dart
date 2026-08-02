import 'dart:async';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:app/core/theme.dart';
import 'package:app/features/auth/providers/auth_provider.dart';

class SplashScreen extends StatefulWidget {
  const SplashScreen({Key? key}) : super(key: key);

  @override
  State<SplashScreen> createState() => _SplashScreenState();
}

class _SplashScreenState extends State<SplashScreen> {
  @override
  void initState() {
    super.initState();
    _tryAutoLogin();
  }

  Future<void> _tryAutoLogin() async {
    await Future.delayed(const Duration(seconds: 2)); // Show splash
    if (!mounted) return;

    final auth = Provider.of<AuthProvider>(context, listen: false);
    final didRestore = await auth.tryRestoreSession();

    if (mounted) {
      Navigator.pushReplacementNamed(context, didRestore ? '/home' : '/login');
    }
  }

  @override
  Widget build(BuildContext context) {
    final textTheme = Theme.of(context).textTheme;
    
    return Scaffold(
      backgroundColor: Colors.white,
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 24.0, vertical: 24.0),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              const Spacer(),
              // Splash Mark
              Center(
                child: Column(
                  children: [
                    Image.asset(
                      'assets/images/silicon.png',
                      height: 80,
                      width: 80,
                      color: AppTheme.slateText,
                      errorBuilder: (context, error, stack) => const Icon(Icons.account_balance, size: 80),
                    ),
                    const SizedBox(height: 16),
                    RichText(
                      text: TextSpan(
                        children: [
                          TextSpan(text: 'Silicon', style: textTheme.headlineLarge?.copyWith(fontSize: 28, color: AppTheme.slateText)),
                          TextSpan(text: 'Induction', style: textTheme.headlineLarge?.copyWith(fontSize: 28, color: AppTheme.primaryBlue)),
                        ],
                      ),
                    ),
                    const SizedBox(height: 8),
                    Text('Smart Campus Induction App', style: textTheme.bodyMedium),
                  ],
                ),
              ),
              const Spacer(),
              
              const Center(child: CircularProgressIndicator()),
              const SizedBox(height: 16),
              Text(
                'Loading your experience...',
                style: textTheme.bodySmall?.copyWith(color: AppTheme.slateTextSecondary),
                textAlign: TextAlign.center,
              ),
              const SizedBox(height: 40),
            ],
          ),
        ),
      ),
    );
  }
}
