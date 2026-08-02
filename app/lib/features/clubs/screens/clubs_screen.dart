import 'package:flutter/material.dart';
import 'dart:convert';
import 'package:http/http.dart' as http;
import 'package:app/core/api_config.dart';
import 'package:app/core/theme.dart';

class ClubsScreen extends StatefulWidget {
  const ClubsScreen({Key? key}) : super(key: key);

  @override
  _ClubsScreenState createState() => _ClubsScreenState();
}

class _ClubsScreenState extends State<ClubsScreen> {
  List<dynamic> clubs = [];
  bool isLoading = true;
  String _selectedFilter = 'all';

  final Map<String, String> _categoryLabels = {
    'all': 'All',
    'technical': 'Technical',
    'cultural': 'Cultural',
    'sports': 'Sports',
    'social': 'Social',
    'other': 'Other',
  };

  @override
  void initState() {
    super.initState();
    fetchClubs();
  }

  Future<void> fetchClubs() async {
    try {
      final response = await http.get(Uri.parse('${ApiConfig.baseUrl}/api/clubs'));
      if (response.statusCode == 200 && mounted) {
        setState(() {
          clubs = jsonDecode(response.body);
          isLoading = false;
        });
      } else {
        if (mounted) setState(() => isLoading = false);
      }
    } catch (e) {
      if (mounted) setState(() => isLoading = false);
    }
  }

  Color _colorForCategory(String? cat) {
    switch ((cat ?? 'other').toLowerCase()) {
      case 'technical': return const Color(0xFF3B82F6);
      case 'cultural': return const Color(0xFFEC4899);
      case 'sports': return const Color(0xFF22C55E);
      case 'social': return const Color(0xFFF59E0B);
      default: return AppTheme.primary;
    }
  }

  @override
  Widget build(BuildContext context) {
    final filtered = _selectedFilter == 'all'
        ? clubs
        : clubs.where((c) => (c['category'] ?? 'other').toString().toLowerCase() == _selectedFilter).toList();

    return Scaffold(
      backgroundColor: AppTheme.slateBg,
      appBar: AppBar(
        title: const Text('Clubs & Communities', style: TextStyle(color: AppTheme.slateText, fontSize: 17, fontWeight: FontWeight.w700)),
        backgroundColor: AppTheme.slateBg,
        elevation: 0,
        iconTheme: const IconThemeData(color: AppTheme.slateText),
        actions: [
          IconButton(
            icon: const Icon(Icons.refresh),
            onPressed: () {
              setState(() => isLoading = true);
              fetchClubs();
            },
          ),
        ],
      ),
      body: Column(
        children: [
          // Filter chips
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
            child: Row(
              children: _categoryLabels.entries.map((entry) {
                final isSelected = _selectedFilter == entry.key;
                return Padding(
                  padding: const EdgeInsets.only(right: 8),
                  child: GestureDetector(
                    onTap: () => setState(() => _selectedFilter = entry.key),
                    child: AnimatedContainer(
                      duration: const Duration(milliseconds: 200),
                      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
                      decoration: BoxDecoration(
                        color: isSelected ? AppTheme.primary : Colors.white,
                        borderRadius: BorderRadius.circular(20),
                        border: Border.all(color: isSelected ? AppTheme.primary : const Color(0xFFE2E8F0)),
                      ),
                      child: Text(
                        entry.value,
                        style: TextStyle(
                          fontSize: 13,
                          fontWeight: FontWeight.w600,
                          color: isSelected ? Colors.white : AppTheme.slateTextSecondary,
                        ),
                      ),
                    ),
                  ),
                );
              }).toList(),
            ),
          ),

          Expanded(
            child: isLoading
                ? const Center(child: CircularProgressIndicator())
                : filtered.isEmpty
                    ? Center(
                        child: Column(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Icon(Icons.groups_outlined, size: 64, color: AppTheme.slateMuted),
                            const SizedBox(height: 12),
                            const Text('No clubs found.', style: TextStyle(color: AppTheme.slateMuted, fontSize: 15)),
                          ],
                        ),
                      )
                    : ListView.builder(
                        padding: const EdgeInsets.symmetric(horizontal: 16),
                        itemCount: filtered.length,
                        itemBuilder: (context, index) {
                          final club = filtered[index];
                          final name = club['name'] ?? 'Club';
                          final category = club['category'] ?? 'other';
                          final description = club['description'] ?? '';
                          final isActive = club['is_active'] ?? true;
                          final color = _colorForCategory(category);

                          return Container(
                            margin: const EdgeInsets.only(bottom: 12),
                            decoration: BoxDecoration(
                              color: Colors.white,
                              borderRadius: BorderRadius.circular(14),
                              border: Border.all(color: const Color(0xFFE2E8F0)),
                            ),
                            child: Padding(
                              padding: const EdgeInsets.all(16),
                              child: Row(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Container(
                                    width: 52,
                                    height: 52,
                                    decoration: BoxDecoration(
                                      color: color.withOpacity(0.12),
                                      borderRadius: BorderRadius.circular(13),
                                    ),
                                    alignment: Alignment.center,
                                    child: Text(
                                      name.isNotEmpty ? name[0].toUpperCase() : '?',
                                      style: TextStyle(color: color, fontSize: 24, fontWeight: FontWeight.w800),
                                    ),
                                  ),
                                  const SizedBox(width: 14),
                                  Expanded(
                                    child: Column(
                                      crossAxisAlignment: CrossAxisAlignment.start,
                                      children: [
                                        Row(
                                          children: [
                                            Expanded(
                                              child: Text(name, style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w700, color: AppTheme.slateText)),
                                            ),
                                            Container(
                                              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                                              decoration: BoxDecoration(
                                                color: isActive ? const Color(0xFFF0FDF4) : const Color(0xFFFFF1F2),
                                                borderRadius: BorderRadius.circular(6),
                                              ),
                                              child: Text(
                                                isActive ? 'Recruiting' : 'Closed',
                                                style: TextStyle(
                                                  fontSize: 10,
                                                  fontWeight: FontWeight.w700,
                                                  color: isActive ? const Color(0xFF16A34A) : const Color(0xFFE11D48),
                                                ),
                                              ),
                                            ),
                                          ],
                                        ),
                                        const SizedBox(height: 4),
                                        Container(
                                          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                                          decoration: BoxDecoration(
                                            color: color.withOpacity(0.08),
                                            borderRadius: BorderRadius.circular(6),
                                          ),
                                          child: Text(
                                            category[0].toUpperCase() + category.substring(1),
                                            style: TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: color),
                                          ),
                                        ),
                                        if (description.isNotEmpty) ...[
                                          const SizedBox(height: 8),
                                          Text(
                                            description,
                                            style: const TextStyle(fontSize: 13, color: AppTheme.slateTextSecondary, height: 1.4),
                                            maxLines: 2,
                                            overflow: TextOverflow.ellipsis,
                                          ),
                                        ],
                                      ],
                                    ),
                                  ),
                                ],
                              ),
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
