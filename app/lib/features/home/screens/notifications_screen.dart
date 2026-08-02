import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;
import 'package:app/core/api_config.dart';
import 'package:app/core/theme.dart';

class NotificationsScreen extends StatefulWidget {
  const NotificationsScreen({super.key});

  @override
  State<NotificationsScreen> createState() => _NotificationsScreenState();
}

class _NotificationsScreenState extends State<NotificationsScreen> {
  int _selectedIndex = 0;
  List<dynamic> _announcements = [];
  bool _isLoading = true;

  @override
  void initState() {
    super.initState();
    _fetchAnnouncements();
  }

  Future<void> _fetchAnnouncements() async {
    try {
      final res = await http.get(Uri.parse('${ApiConfig.baseUrl}/api/cms/announcements'));
      if (res.statusCode == 200 && mounted) {
        final data = jsonDecode(res.body);
        setState(() {
          _announcements = data['data'] ?? [];
          _isLoading = false;
        });
      } else {
        if (mounted) setState(() => _isLoading = false);
      }
    } catch (e) {
      if (mounted) setState(() => _isLoading = false);
    }
  }

  String _timeAgo(String? dateStr) {
    if (dateStr == null) return '';
    try {
      final dt = DateTime.parse(dateStr).toLocal();
      final diff = DateTime.now().difference(dt);
      if (diff.inMinutes < 60) return '${diff.inMinutes}m ago';
      if (diff.inHours < 24) return '${diff.inHours}h ago';
      return '${diff.inDays}d ago';
    } catch (_) {
      return '';
    }
  }

  IconData _iconForCategory(String? cat) {
    switch ((cat ?? 'general').toLowerCase()) {
      case 'urgent':
        return Icons.warning_amber_rounded;
      case 'academics':
        return Icons.school_outlined;
      case 'clubs':
        return Icons.groups_outlined;
      default:
        return Icons.campaign_outlined;
    }
  }

  @override
  Widget build(BuildContext context) {
    final urgentAnnouncements = _announcements
        .where((a) => (a['category'] ?? '').toString().toLowerCase() == 'urgent')
        .toList();

    final displayList = _selectedIndex == 0 ? _announcements : urgentAnnouncements;

    return Scaffold(
      backgroundColor: AppTheme.slateBg,
      appBar: AppBar(
        backgroundColor: AppTheme.slateBg,
        foregroundColor: AppTheme.slateText,
        elevation: 0,
        centerTitle: true,
        title: const Text('Notifications', style: TextStyle(fontSize: 17, fontWeight: FontWeight.w700)),
        actions: [
          IconButton(
            icon: const Icon(Icons.refresh, size: 22),
            onPressed: () {
              setState(() => _isLoading = true);
              _fetchAnnouncements();
            },
            color: AppTheme.slateText,
          )
        ],
      ),
      body: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 8),
            child: Container(
              padding: const EdgeInsets.all(4),
              decoration: BoxDecoration(
                color: AppTheme.slateSurfaceElevated,
                borderRadius: BorderRadius.circular(11),
              ),
              child: Row(
                children: [
                  _Segment(
                    title: 'All',
                    count: _announcements.length,
                    isActive: _selectedIndex == 0,
                    onTap: () => setState(() => _selectedIndex = 0),
                  ),
                  _Segment(
                    title: 'Alerts',
                    count: urgentAnnouncements.length,
                    isActive: _selectedIndex == 1,
                    onTap: () => setState(() => _selectedIndex = 1),
                  ),
                ],
              ),
            ),
          ),

          const Padding(
            padding: EdgeInsets.fromLTRB(18, 10, 18, 10),
            child: Text('Recent', style: TextStyle(fontSize: 13, fontWeight: FontWeight.w700, color: AppTheme.slateText)),
          ),

          Expanded(
            child: _isLoading
                ? const Center(child: CircularProgressIndicator())
                : displayList.isEmpty
                    ? Center(
                        child: Column(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Icon(Icons.notifications_none_outlined, size: 64, color: AppTheme.slateMuted),
                            const SizedBox(height: 12),
                            const Text('No notifications yet.', style: TextStyle(color: AppTheme.slateMuted, fontSize: 15)),
                          ],
                        ),
                      )
                    : ListView.separated(
                        padding: const EdgeInsets.symmetric(horizontal: 18),
                        itemCount: displayList.length,
                        separatorBuilder: (_, __) => const Divider(height: 1, color: AppTheme.hairline),
                        itemBuilder: (context, index) {
                          final item = displayList[index];
                          final category = item['category'] ?? 'general';
                          final title = item['title'] ?? 'Announcement';
                          final content = item['content'] ?? '';
                          final time = _timeAgo(item['published_at'] ?? item['created_at']);

                          return Padding(
                            padding: const EdgeInsets.symmetric(vertical: 12),
                            child: Row(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Container(
                                  width: 40,
                                  height: 40,
                                  decoration: BoxDecoration(
                                    color: AppTheme.primarySoft,
                                    borderRadius: BorderRadius.circular(10),
                                  ),
                                  child: Icon(_iconForCategory(category), color: AppTheme.primary, size: 19),
                                ),
                                const SizedBox(width: 12),
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    children: [
                                      Text(title, style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w700, color: AppTheme.slateText)),
                                      const SizedBox(height: 2),
                                      Text(content, style: const TextStyle(fontSize: 12, color: AppTheme.slateTextSecondary, height: 1.45), maxLines: 2, overflow: TextOverflow.ellipsis),
                                      const SizedBox(height: 4),
                                      Text(time, style: const TextStyle(fontSize: 11, color: AppTheme.slateMuted)),
                                    ],
                                  ),
                                ),
                              ],
                            ),
                          );
                        },
                      ),
          ),
        ],
      ),
    );
  }
}

class _Segment extends StatelessWidget {
  final String title;
  final int count;
  final bool isActive;
  final VoidCallback onTap;

  const _Segment({required this.title, required this.count, required this.isActive, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return Expanded(
      child: GestureDetector(
        onTap: onTap,
        child: Container(
          padding: const EdgeInsets.symmetric(vertical: 9),
          decoration: BoxDecoration(
            color: isActive ? AppTheme.slateBg : Colors.transparent,
            borderRadius: BorderRadius.circular(8),
            boxShadow: isActive ? [BoxShadow(color: Colors.black.withValues(alpha: 0.05), blurRadius: 3, offset: const Offset(0, 1))] : [],
          ),
          child: Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Text(
                title,
                style: TextStyle(
                  fontSize: 12.5,
                  fontWeight: FontWeight.w600,
                  color: isActive ? AppTheme.primary : AppTheme.slateTextSecondary,
                ),
              ),
              if (count > 0) ...[
                const SizedBox(width: 6),
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 1),
                  decoration: BoxDecoration(
                    color: AppTheme.primary,
                    borderRadius: BorderRadius.circular(999),
                  ),
                  child: Text(
                    count.toString(),
                    style: const TextStyle(color: Colors.white, fontSize: 10, fontWeight: FontWeight.w700),
                  ),
                ),
              ]
            ],
          ),
        ),
      ),
    );
  }
}
