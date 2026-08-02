import 'package:flutter/material.dart';
import 'package:app/core/theme.dart';
import 'package:app/features/home/screens/navigator_screen.dart';

class AttendanceMarkedScreen extends StatelessWidget {
  final String sessionName;
  final String timeMarked;
  final String location;

  const AttendanceMarkedScreen({
    super.key,
    required this.sessionName,
    required this.timeMarked,
    required this.location,
  });

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppTheme.slateBg,
      body: SafeArea(
        child: Column(
          children: [
            const SizedBox(height: 24),
            // Success Badge
            SizedBox(
              width: 130,
              height: 130,
              child: Stack(
                alignment: Alignment.center,
                children: [
                  Container(
                    width: 76,
                    height: 76,
                    decoration: const BoxDecoration(
                      color: AppTheme.success,
                      shape: BoxShape.circle,
                    ),
                    child: const Icon(Icons.check, color: Colors.white, size: 36),
                  ),
                  // Decorative confetti dots could be added here using Positioned
                ],
              ),
            ),
            const SizedBox(height: 18),
            
            // Headline
            const Padding(
              padding: EdgeInsets.symmetric(horizontal: 24),
              child: Text(
                'Attendance Marked!',
                textAlign: TextAlign.center,
                style: TextStyle(fontSize: 19, fontWeight: FontWeight.w800, color: AppTheme.slateText, height: 1.3),
              ),
            ),
            const SizedBox(height: 6),
            const Text(
              'Your attendance has been successfully recorded.',
              textAlign: TextAlign.center,
              style: TextStyle(fontSize: 12.5, color: AppTheme.slateMuted),
            ),
            const SizedBox(height: 22),
            
            // Info Card
            Container(
              margin: const EdgeInsets.symmetric(horizontal: 18),
              decoration: BoxDecoration(
                border: Border.all(color: AppTheme.hairline),
                borderRadius: BorderRadius.circular(12),
              ),
              child: Column(
                children: [
                  _InfoRow(icon: Icons.event_note, title: 'Session', value: sessionName),
                  const Divider(height: 1, color: AppTheme.hairline),
                  _InfoRow(icon: Icons.access_time, title: 'Time Marked', value: timeMarked),
                  const Divider(height: 1, color: AppTheme.hairline),
                  _InfoRow(icon: Icons.location_on_outlined, title: 'Location', value: location),
                ],
              ),
            ),
            
            const Spacer(),
            
            // Done Button
            Padding(
              padding: const EdgeInsets.all(18.0),
              child: ElevatedButton(
                onPressed: () {
                  // Pop back to root or home
                  Navigator.of(context).pushAndRemoveUntil(
                    MaterialPageRoute(builder: (_) => const NavigatorScreen()),
                    (route) => false,
                  );
                },
                child: const Text('Back to Home'),
              ),
            )
          ],
        ),
      ),
    );
  }
}

class _InfoRow extends StatelessWidget {
  final IconData icon;
  final String title;
  final String value;

  const _InfoRow({required this.icon, required this.title, required this.value});

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.all(14),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(icon, size: 18, color: AppTheme.slateMuted),
          const SizedBox(width: 12),
          Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(title, style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w700, color: AppTheme.slateText)),
              const SizedBox(height: 1),
              Text(value, style: const TextStyle(fontSize: 12, color: AppTheme.slateMuted)),
            ],
          )
        ],
      ),
    );
  }
}
