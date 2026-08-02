import 'dart:async';
import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';
import 'package:app/core/api_config.dart';
import 'package:provider/provider.dart';
import 'package:app/features/auth/providers/auth_provider.dart';
import 'package:app/core/theme.dart';

class QnAScreen extends StatefulWidget {
  const QnAScreen({Key? key}) : super(key: key);

  @override
  State<QnAScreen> createState() => _QnAScreenState();
}

class _QnAScreenState extends State<QnAScreen> {
  // --- State ---
  List<Map<String, dynamic>> _questions = [];
  bool _loading = true;
  String? _error;
  
  // The ID of the board we're displaying
  // In real use you'd pick this based on navigation args, for now use a well-known "college" board
  static const _boardId = 'default';

  final _controller = TextEditingController();
  bool _isAnonymous = false;
  String _selectedFilter = 'All Topics';
  final List<String> _filters = ['All Topics', 'Academics', 'Campus Life', 'Clubs', 'Placements'];
  
  Timer? _pollTimer;
  String? _token;

  @override
  void initState() {
    super.initState();
    _init();
  }

  Future<void> _init() async {
    final prefs = await SharedPreferences.getInstance();
    _token = prefs.getString('token') ?? '';
    await _fetchQuestions();
    // Poll for updates every 15 seconds (SSE would be ideal but simpler for now)
    _pollTimer = Timer.periodic(const Duration(seconds: 15), (_) => _fetchQuestions());
  }

  @override
  void dispose() {
    _pollTimer?.cancel();
    _controller.dispose();
    super.dispose();
  }

  Future<void> _fetchQuestions() async {
    if (_token == null) return;
    try {
      final res = await http.get(
        Uri.parse('${ApiConfig.baseUrl}/api/qna/boards/$_boardId/questions'),
        headers: {'Authorization': 'Bearer $_token'},
      );
      if (res.statusCode == 200) {
        final data = jsonDecode(res.body);
        final List raw = data['questions'] ?? [];
        if (mounted) {
          setState(() {
            _questions = raw.map((q) => Map<String, dynamic>.from(q)).toList();
            _loading = false;
          });
        }
      } else {
        if (mounted) setState(() { _loading = false; });
      }
    } catch (e) {
      if (mounted) setState(() { _loading = false; _error = e.toString(); });
    }
  }

  Future<void> _postQuestion() async {
    final text = _controller.text.trim();
    if (text.isEmpty) return;

    try {
      final res = await http.post(
        Uri.parse('${ApiConfig.baseUrl}/api/qna/boards/$_boardId/questions'),
        headers: {
          'Authorization': 'Bearer $_token',
          'Content-Type': 'application/json',
        },
        body: jsonEncode({
          'content': text,
          'tags': [],
          'is_anonymous': _isAnonymous,
          'is_live_session': false,
        }),
      );

      if (res.statusCode == 200 || res.statusCode == 201) {
        _controller.clear();
        if (!mounted) return;
        Navigator.pop(context);
        _fetchQuestions();
      } else {
        final data = jsonDecode(res.body);
        if (!mounted) return;
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(data['error'] ?? 'Failed to post question')),
        );
      }
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Network error: $e')),
      );
    }
  }

  Future<void> _upvoteQuestion(String questionId) async {
    try {
      await http.post(
        Uri.parse('${ApiConfig.baseUrl}/api/qna/questions/$questionId/upvote'),
        headers: {'Authorization': 'Bearer $_token'},
      );
      _fetchQuestions();
    } catch (_) {}
  }

  void _showAnswersBottomSheet(Map<String, dynamic> q) async {
    // Fetch answers for this question
    List<Map<String, dynamic>> answers = [];
    try {
      final res = await http.get(
        Uri.parse('${ApiConfig.baseUrl}/api/qna/questions/${q['id']}/answers'),
        headers: {'Authorization': 'Bearer $_token'},
      );
      if (res.statusCode == 200) {
        final data = jsonDecode(res.body);
        answers = List<Map<String, dynamic>>.from(data['answers'] ?? []);
      }
    } catch (_) {}

    if (!mounted) return;

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (ctx) => DraggableScrollableSheet(
        initialChildSize: 0.6,
        maxChildSize: 0.95,
        minChildSize: 0.3,
        builder: (ctx, scrollCtrl) => Container(
          decoration: const BoxDecoration(
            color: Colors.white,
            borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
          ),
          child: Column(
            children: [
              // Handle
              Container(
                margin: const EdgeInsets.only(top: 12),
                width: 40,
                height: 4,
                decoration: BoxDecoration(
                  color: const Color(0xFFE2E8F0),
                  borderRadius: BorderRadius.circular(2),
                ),
              ),
              Padding(
                padding: const EdgeInsets.all(20),
                child: Text(
                  q['content'] ?? '',
                  style: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold, color: Color(0xFF0F172A)),
                ),
              ),
              const Divider(height: 1),
              Expanded(
                child: answers.isEmpty
                    ? const Center(child: Text('No answers yet.', style: TextStyle(color: Color(0xFF94A3B8))))
                    : ListView.separated(
                        controller: scrollCtrl,
                        padding: const EdgeInsets.all(16),
                        itemCount: answers.length,
                        separatorBuilder: (_, __) => const Divider(),
                        itemBuilder: (_, i) {
                          final ans = answers[i];
                          return Container(
                            padding: const EdgeInsets.all(14),
                            decoration: BoxDecoration(
                              color: ans['is_official'] == true ? const Color(0xFFF0FDF4) : Colors.white,
                              borderRadius: BorderRadius.circular(12),
                              border: Border.all(
                                color: ans['is_official'] == true ? const Color(0xFF86EFAC) : const Color(0xFFE2E8F0),
                              ),
                            ),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                if (ans['is_official'] == true)
                                  Container(
                                    margin: const EdgeInsets.only(bottom: 8),
                                    padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                                    decoration: BoxDecoration(
                                      color: const Color(0xFF16A34A),
                                      borderRadius: BorderRadius.circular(6),
                                    ),
                                    child: const Text('Official Answer', style: TextStyle(color: Colors.white, fontSize: 11, fontWeight: FontWeight.bold)),
                                  ),
                                Text(ans['content'] ?? '', style: const TextStyle(fontSize: 14, color: Color(0xFF0F172A), height: 1.5)),
                                const SizedBox(height: 8),
                                Text(
                                  'by ${ans['author_username'] ?? 'Unknown'} • ${ans['author_type'] ?? ''}',
                                  style: const TextStyle(fontSize: 11, color: Color(0xFF94A3B8)),
                                ),
                              ],
                            ),
                          );
                        },
                      ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  void _showAskQuestionSheet(String username) {
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setSheetState) => Padding(
          padding: EdgeInsets.only(bottom: MediaQuery.of(ctx).viewInsets.bottom),
          child: Container(
            decoration: const BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
            ),
            padding: const EdgeInsets.fromLTRB(24, 12, 24, 32),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Center(
                  child: Container(
                    width: 40, height: 4,
                    decoration: BoxDecoration(color: const Color(0xFFE2E8F0), borderRadius: BorderRadius.circular(2)),
                  ),
                ),
                const SizedBox(height: 20),
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    const Text('Ask a Question', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w700, color: Color(0xFF0F172A))),
                    IconButton(icon: const Icon(Icons.close, color: Color(0xFF94A3B8)), onPressed: () => Navigator.pop(ctx)),
                  ],
                ),
                const SizedBox(height: 16),
                TextField(
                  controller: _controller,
                  maxLines: 4,
                  decoration: InputDecoration(
                    hintText: 'What would you like to ask?',
                    hintStyle: const TextStyle(color: Color(0xFF94A3B8)),
                    border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
                    enabledBorder: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(12),
                      borderSide: const BorderSide(color: Color(0xFFE2E8F0)),
                    ),
                  ),
                ),
                const SizedBox(height: 12),
                SwitchListTile(
                  contentPadding: EdgeInsets.zero,
                  title: const Text('Post anonymously', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w500)),
                  value: _isAnonymous,
                  onChanged: (val) {
                    setSheetState(() => _isAnonymous = val);
                    setState(() => _isAnonymous = val);
                  },
                ),
                const SizedBox(height: 16),
                ElevatedButton(
                  onPressed: _postQuestion,
                  style: ElevatedButton.styleFrom(minimumSize: const Size(double.infinity, 52), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12))),
                  child: const Text('Post Question', style: TextStyle(fontWeight: FontWeight.bold)),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildFilterChips() {
    return SingleChildScrollView(
      scrollDirection: Axis.horizontal,
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
      child: Row(
        children: _filters.map((filter) {
          final isSelected = _selectedFilter == filter;
          return Padding(
            padding: const EdgeInsets.only(right: 8),
            child: GestureDetector(
              onTap: () => setState(() => _selectedFilter = filter),
              child: AnimatedContainer(
                duration: const Duration(milliseconds: 200),
                padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
                decoration: BoxDecoration(
                  color: isSelected ? AppTheme.slateText : const Color(0xFFF1F5F9),
                  borderRadius: BorderRadius.circular(20),
                ),
                child: Text(
                  filter,
                  style: TextStyle(
                    fontSize: 13,
                    fontWeight: FontWeight.w600,
                    color: isSelected ? Colors.white : const Color(0xFF64748B),
                  ),
                ),
              ),
            ),
          );
        }).toList(),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final user = Provider.of<AuthProvider>(context).user;
    final bool isPrivileged = user?.role == 'admin' || user?.role == 'developer' || user?.role == 'teacher';

    return Scaffold(
      backgroundColor: Colors.white,
      appBar: AppBar(
        title: const Text('Q&A Forum', style: TextStyle(color: Color(0xFF0F172A), fontSize: 17, fontWeight: FontWeight.w700)),
        backgroundColor: Colors.white,
        elevation: 0,
        iconTheme: const IconThemeData(color: Color(0xFF0F172A)),
        actions: [
          IconButton(
            icon: const Icon(Icons.refresh),
            onPressed: () {
              setState(() => _loading = true);
              _fetchQuestions();
            },
          ),
        ],
        bottom: PreferredSize(
          preferredSize: const Size.fromHeight(1),
          child: Container(color: const Color(0xFFE2E8F0), height: 1),
        ),
      ),
      body: Column(
        children: [
          _buildFilterChips(),
          Expanded(
            child: _loading
                ? const Center(child: CircularProgressIndicator())
                : _error != null
                    ? Center(child: Text('Error: $_error'))
                    : _questions.isEmpty
                        ? const Center(
                            child: Column(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                Icon(Icons.forum_outlined, size: 64, color: Color(0xFFCBD5E1)),
                                SizedBox(height: 16),
                                Text('No questions yet.', style: TextStyle(color: Color(0xFF64748B), fontSize: 16)),
                                SizedBox(height: 4),
                                Text('Be the first to ask!', style: TextStyle(color: Color(0xFF94A3B8))),
                              ],
                            ),
                          )
                        : ListView.builder(
                            padding: const EdgeInsets.all(16),
                            itemCount: _questions.length,
                            itemBuilder: (ctx, i) => _buildQuestionCard(_questions[i], isPrivileged),
                          ),
          ),
        ],
      ),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: () => _showAskQuestionSheet(user?.username ?? 'Guest'),
        icon: const Icon(Icons.add, color: Colors.white),
        label: const Text('Ask', style: TextStyle(color: Colors.white, fontWeight: FontWeight.bold)),
        backgroundColor: const Color(0xFF002D62),
      ),
    );
  }

  Widget _buildQuestionCard(Map<String, dynamic> q, bool isPrivileged) {
    return GestureDetector(
      onTap: () => _showAnswersBottomSheet(q),
      child: Container(
        margin: const EdgeInsets.only(bottom: 16),
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(16),
          border: Border.all(color: const Color(0xFFE2E8F0)),
          boxShadow: [
            BoxShadow(
              color: Colors.black.withOpacity(0.03),
              blurRadius: 8,
              offset: const Offset(0, 2),
            ),
          ],
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                CircleAvatar(
                  radius: 16,
                  backgroundColor: const Color(0xFF3B82F6),
                  child: Text(
                    (q['student_name'] ?? q['is_anonymous'] == true ? 'A' : 'S')[0].toUpperCase(),
                    style: const TextStyle(color: Colors.white, fontSize: 12, fontWeight: FontWeight.bold),
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: Text(
                    q['is_anonymous'] == true ? 'Anonymous' : (q['student_name'] ?? 'Student'),
                    style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: Color(0xFF0F172A)),
                  ),
                ),
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                  decoration: BoxDecoration(
                    color: _statusColor(q['status']).withOpacity(0.1),
                    borderRadius: BorderRadius.circular(6),
                  ),
                  child: Text(
                    q['status'] ?? 'pending',
                    style: TextStyle(fontSize: 11, fontWeight: FontWeight.bold, color: _statusColor(q['status'])),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 12),
            Text(
              q['content'] ?? '',
              style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w600, color: Color(0xFF0F172A), height: 1.5),
            ),
            const SizedBox(height: 14),
            Row(
              children: [
                InkWell(
                  onTap: () => _upvoteQuestion(q['id']),
                  borderRadius: BorderRadius.circular(8),
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                    decoration: BoxDecoration(
                      color: const Color(0xFFEEF3FF),
                      borderRadius: BorderRadius.circular(8),
                    ),
                    child: Row(
                      children: [
                        const Icon(Icons.thumb_up_outlined, color: Color(0xFF3B82F6), size: 14),
                        const SizedBox(width: 6),
                        Text(
                          '${q['upvote_count'] ?? 0}',
                          style: const TextStyle(fontSize: 13, fontWeight: FontWeight.bold, color: Color(0xFF3B82F6)),
                        ),
                      ],
                    ),
                  ),
                ),
                const Spacer(),
                const Icon(Icons.comment_outlined, size: 16, color: Color(0xFF94A3B8)),
                const SizedBox(width: 4),
                const Text('View answers', style: TextStyle(fontSize: 12, color: Color(0xFF94A3B8))),
                const Icon(Icons.chevron_right, size: 16, color: Color(0xFF94A3B8)),
              ],
            ),
          ],
        ),
      ),
    );
  }

  Color _statusColor(String? status) {
    switch (status) {
      case 'approved': return const Color(0xFF16A34A);
      case 'pending': return const Color(0xFFD97706);
      case 'rejected': return const Color(0xFFDC2626);
      default: return const Color(0xFF94A3B8);
    }
  }
}
