import 'package:flutter/material.dart';
import 'package:app/core/theme.dart';

class AnnouncementDetailScreen extends StatelessWidget {
  final String title;
  final String content;
  final String category;
  final String createdAt;

  const AnnouncementDetailScreen({
    super.key,
    required this.title,
    required this.content,
    required this.category,
    required this.createdAt,
  });

  Color _catColor(String cat) {
    switch (cat.toLowerCase()) {
      case 'academics': return AppTheme.success;
      case 'clubs': return AppTheme.purple;
      case 'urgent': return AppTheme.warning;
      default: return AppTheme.primary;
    }
  }

  Color _catBg(String cat) {
    switch (cat.toLowerCase()) {
      case 'academics': return AppTheme.successBg;
      case 'clubs': return AppTheme.purpleBg;
      case 'urgent': return AppTheme.warningBg;
      default: return AppTheme.primarySoft;
    }
  }

  @override
  Widget build(BuildContext context) {
    final String cat = category;
    final String bodyText = content;

    return Scaffold(
      backgroundColor: AppTheme.slateBg,
      body: CustomScrollView(
        slivers: [
          SliverAppBar(
            pinned: true,
            backgroundColor: AppTheme.primaryBlue,
            foregroundColor: Colors.white,
            title: const Text('Announcement', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700)),
            actions: [
              IconButton(
                icon: const Icon(Icons.share_outlined, size: 20),
                onPressed: () {},
              ),
            ],
          ),
          SliverToBoxAdapter(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                // Category banner
                Container(
                  width: double.infinity,
                  padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 20),
                  decoration: BoxDecoration(
                    gradient: LinearGradient(
                      colors: [AppTheme.primaryBlue, AppTheme.primary],
                      begin: Alignment.topLeft,
                      end: Alignment.bottomRight,
                    ),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          Container(
                            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                            decoration: BoxDecoration(
                              color: Colors.white.withValues(alpha: 0.2),
                              borderRadius: BorderRadius.circular(999),
                            ),
                            child: Text(cat.toUpperCase(),
                                style: const TextStyle(fontSize: 10.5, fontWeight: FontWeight.w700, color: Colors.white, letterSpacing: 0.5)),
                          ),
                        ],
                      ),
                      const SizedBox(height: 12),
                      Text(title,
                          style: const TextStyle(fontSize: 19, fontWeight: FontWeight.w800, color: Colors.white, height: 1.3)),
                    ],
                  ),
                ),

                Padding(
                  padding: const EdgeInsets.all(18),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      // Meta row
                      Row(
                        children: [
                           Icon(Icons.person_outline, size: 15, color: AppTheme.primary),
                          const SizedBox(width: 5),
                          Text('Admin', style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: AppTheme.primary)),
                          const Spacer(),
                          Icon(Icons.access_time, size: 14, color: AppTheme.slateMuted),
                          const SizedBox(width: 4),
                          Text(createdAt, style: TextStyle(fontSize: 12, color: AppTheme.slateMuted)),
                        ],
                      ),
                      const SizedBox(height: 16),
                      const Divider(height: 1, color: Color(0xFFE2E8F0)),
                      const SizedBox(height: 16),

                       // Body
                      Text(
                        bodyText.isNotEmpty ? bodyText : 'No additional details provided.',
                        style: TextStyle(fontSize: 13.5, color: AppTheme.slateBody, height: 1.65),
                      ),
                      const SizedBox(height: 24),

                      // Action row
                      Row(
                        children: [
                          _ActionChip(icon: Icons.thumb_up_outlined, label: 'Like', onTap: () {}),
                          const SizedBox(width: 16),
                          _ActionChip(icon: Icons.bookmark_border, label: 'Save', onTap: () {}),
                          const Spacer(),
                          _ActionChip(icon: Icons.share_outlined, label: 'Share', onTap: () {}),
                        ],
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _ActionChip extends StatelessWidget {
  final IconData icon;
  final String label;
  final VoidCallback onTap;
  const _ActionChip({required this.icon, required this.label, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      child: Row(
        children: [
          Icon(icon, size: 18, color: AppTheme.slateMuted),
          const SizedBox(width: 5),
          Text(label, style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w600, color: AppTheme.slateMuted)),
        ],
      ),
    );
  }
}
