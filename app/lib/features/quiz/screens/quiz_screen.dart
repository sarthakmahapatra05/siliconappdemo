import 'dart:async';
import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';
import 'package:app/core/api_config.dart';
import 'package:provider/provider.dart';
import 'package:app/features/auth/providers/auth_provider.dart';

// ---- Student / Spectator Screen ----
class QuizScreen extends StatefulWidget {
  const QuizScreen({Key? key}) : super(key: key);

  @override
  State<QuizScreen> createState() => _QuizScreenState();
}

class _QuizScreenState extends State<QuizScreen> {
  http.Client? _sseClient;
  StreamSubscription? _sub;

  // Session join
  final _codeCtrl = TextEditingController();
  bool _joined = false;
  String? _sessionCode;
  String? _username;

  // Game state
  String _phase = 'lobby'; // lobby, question, answered, reveal, ended
  String? _questionText;
  List<String> _options = [];
  int? _selectedIndex;
  int? _correctIndex;
  String _statusMsg = 'Enter a session code to join the quiz.';

  final List<Color> _optColors = [
    const Color(0xFFE21B3C), // Red
    const Color(0xFF1368CE), // Blue
    const Color(0xFFD89E00), // Yellow
    const Color(0xFF26890C), // Green
  ];
  final List<IconData> _optIcons = [
    Icons.circle,
    Icons.square,
    Icons.star,
    Icons.diamond,
  ];

  @override
  void dispose() {
    _sub?.cancel();
    _sseClient?.close();
    _codeCtrl.dispose();
    super.dispose();
  }

  Future<void> _joinSession() async {
    final code = _codeCtrl.text.trim().toUpperCase();
    if (code.isEmpty) return;

    final prefs = await SharedPreferences.getInstance();
    final token = prefs.getString('token') ?? '';

    // Verify session exists
    final res = await http.get(
      Uri.parse('${ApiConfig.baseUrl}/api/quiz/sessions/by-code/$code'),
      headers: {'Authorization': 'Bearer $token'},
    );

    if (res.statusCode != 200) {
      setState(() => _statusMsg = 'Session not found. Check the code and try again.');
      return;
    }

    // Join session
    final joinRes = await http.post(
      Uri.parse('${ApiConfig.baseUrl}/api/quiz/sessions/$code/join'),
      headers: {'Authorization': 'Bearer $token'},
    );

    if (joinRes.statusCode != 200) {
      setState(() => _statusMsg = 'Failed to join the session.');
      return;
    }

    if (!mounted) return;
    final authProvider = Provider.of<AuthProvider>(context, listen: false);
    final user = authProvider.user;
    _username = user?.username ?? 'Student';
    _sessionCode = code;

    _connectSSE(code, token);

    setState(() {
      _joined = true;
      _phase = 'lobby';
      _statusMsg = 'You\'re in! Waiting for the host to start...';
    });
  }

  Future<void> _connectSSE(String code, String token) async {
    final request = http.Request('GET', Uri.parse('${ApiConfig.baseUrl}/api/quiz/sessions/$code/stream?token=$token'));
    _sseClient = http.Client();
    try {
      final response = await _sseClient!.send(request);
      _sub = response.stream.transform(utf8.decoder).listen((data) {
        if (data.startsWith('data: ')) {
          final rawJson = data.substring(6).trim();
          if (rawJson.isNotEmpty) {
            _onMessage(rawJson);
          }
        }
      }, onDone: _onDisconnect);
    } catch (e) {
      _onDisconnect();
    }
  }

  void _onMessage(dynamic raw) {
    final data = jsonDecode(raw as String);
    final type = data['type'] as String;
    final code = data['sessionCode'] as String?;

    if (code != null && code != _sessionCode) return; // ignore other sessions

    if (type == 'quiz_start') {
      setState(() {
        _phase = 'question';
        _questionText = data['question'] as String;
        _options = List<String>.from(data['options']);
        _selectedIndex = null;
        _correctIndex = null;
      });
    } else if (type == 'quiz_reveal') {
      setState(() {
        _phase = 'reveal';
        _correctIndex = data['correctIndex'] as int;
      });
    } else if (type == 'session_closed') {
      setState(() {
        _phase = 'ended';
        _statusMsg = 'The quiz has ended. Thanks for playing!';
      });
    }
  }

  void _onDisconnect() {
    if (mounted) {
      setState(() => _statusMsg = 'Disconnected from quiz server.');
    }
  }

  Future<void> _submitAnswer(int index) async {
    if (_phase != 'question') return;
    _selectedIndex = index;
    setState(() => _phase = 'answered');

    final prefs = await SharedPreferences.getInstance();
    final token = prefs.getString('token') ?? '';

    await http.post(
      Uri.parse('${ApiConfig.baseUrl}/api/quiz/sessions/$_sessionCode/answer'),
      headers: {
        'Authorization': 'Bearer $token',
        'Content-Type': 'application/json'
      },
      body: jsonEncode({'answerIndex': index}),
    );
  }

  // ---- Build ----
  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: const Color(0xFF1a1a2e),
      appBar: AppBar(
        title: Text(_joined ? 'Live Quiz — $_sessionCode' : 'Live Quiz'),
        backgroundColor: Colors.transparent,
        elevation: 0,
        foregroundColor: Colors.white,
        actions: [
          if (_joined)
            IconButton(
              icon: const Icon(Icons.logout),
              onPressed: () => setState(() {
                _joined = false;
                _phase = 'lobby';
                _sub?.cancel();
                _sseClient?.close();
              }),
            )
        ],
      ),
      body: _joined ? _buildGameScreen() : _buildJoinScreen(),
    );
  }

  Widget _buildJoinScreen() {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(32),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
              padding: const EdgeInsets.all(24),
              decoration: BoxDecoration(
                gradient: const LinearGradient(
                  colors: [Color(0xFF7c3aed), Color(0xFF4f46e5)],
                  begin: Alignment.topLeft,
                  end: Alignment.bottomRight,
                ),
                borderRadius: BorderRadius.circular(24),
              ),
              child: const Icon(Icons.quiz_rounded, size: 80, color: Colors.white),
            ),
            const SizedBox(height: 32),
            const Text(
              'Join a Live Quiz',
              style: TextStyle(color: Colors.white, fontSize: 28, fontWeight: FontWeight.bold),
            ),
            const SizedBox(height: 8),
            const Text(
              'Enter the 6-character code from your host',
              style: TextStyle(color: Colors.white60),
            ),
            const SizedBox(height: 32),
            TextField(
              controller: _codeCtrl,
              textCapitalization: TextCapitalization.characters,
              textAlign: TextAlign.center,
              style: const TextStyle(
                color: Colors.white,
                fontSize: 28,
                fontWeight: FontWeight.bold,
                letterSpacing: 8,
              ),
              decoration: InputDecoration(
                hintText: 'XXXXXX',
                hintStyle: const TextStyle(color: Colors.white30, letterSpacing: 8),
                filled: true,
                fillColor: Colors.white12,
                border: OutlineInputBorder(
                  borderRadius: BorderRadius.circular(16),
                  borderSide: BorderSide.none,
                ),
              ),
            ),
            const SizedBox(height: 16),
            SizedBox(
              width: double.infinity,
              child: ElevatedButton(
                onPressed: _joinSession,
                style: ElevatedButton.styleFrom(
                  backgroundColor: const Color(0xFF7c3aed),
                  padding: const EdgeInsets.symmetric(vertical: 18),
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                ),
                child: const Text('Join Now', style: TextStyle(fontSize: 18, color: Colors.white, fontWeight: FontWeight.bold)),
              ),
            ),
            if (_statusMsg.isNotEmpty) ...[
              const SizedBox(height: 16),
              Text(_statusMsg, style: const TextStyle(color: Colors.white60), textAlign: TextAlign.center),
            ]
          ],
        ),
      ),
    );
  }

  Widget _buildGameScreen() {
    switch (_phase) {
      case 'lobby':
        return _buildLobby();
      case 'question':
        return _buildQuestion();
      case 'answered':
        return _buildAnswered();
      case 'reveal':
        return _buildReveal();
      case 'ended':
        return _buildEnded();
      default:
        return const SizedBox();
    }
  }

  Widget _buildLobby() {
    return Center(
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          const SizedBox(
            width: 80,
            height: 80,
            child: CircularProgressIndicator(color: Color(0xFF7c3aed), strokeWidth: 6),
          ),
          const SizedBox(height: 32),
          const Text('You\'re in the Lobby!', style: TextStyle(color: Colors.white, fontSize: 24, fontWeight: FontWeight.bold)),
          const SizedBox(height: 8),
          const Text('Waiting for the host to start the quiz...', style: TextStyle(color: Colors.white60)),
        ],
      ),
    );
  }

  Widget _buildQuestion() {
    return Padding(
      padding: const EdgeInsets.all(16),
      child: Column(
        children: [
          const SizedBox(height: 16),
          Container(
            padding: const EdgeInsets.all(24),
            decoration: BoxDecoration(
              color: Colors.white10,
              borderRadius: BorderRadius.circular(20),
            ),
            child: Text(
              _questionText ?? '',
              style: const TextStyle(color: Colors.white, fontSize: 24, fontWeight: FontWeight.bold),
              textAlign: TextAlign.center,
            ),
          ),
          const SizedBox(height: 24),
          Expanded(
            child: GridView.count(
              crossAxisCount: 2,
              crossAxisSpacing: 12,
              mainAxisSpacing: 12,
              children: List.generate(_options.length, (i) => _buildOptionTile(i)),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildOptionTile(int index) {
    return GestureDetector(
      onTap: () => _submitAnswer(index),
      child: Container(
        decoration: BoxDecoration(
          color: _optColors[index % _optColors.length],
          borderRadius: BorderRadius.circular(16),
        ),
        padding: const EdgeInsets.all(16),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Icon(_optIcons[index % _optIcons.length], color: Colors.white, size: 32),
            const SizedBox(height: 8),
            Text(
              _options[index],
              style: const TextStyle(color: Colors.white, fontSize: 20, fontWeight: FontWeight.bold),
              textAlign: TextAlign.center,
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildAnswered() {
    return Center(
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Container(
            padding: const EdgeInsets.all(32),
            decoration: BoxDecoration(
              color: Colors.white12,
              borderRadius: BorderRadius.circular(24),
            ),
            child: const Icon(Icons.how_to_vote, size: 80, color: Color(0xFF7c3aed)),
          ),
          const SizedBox(height: 24),
          const Text('Answer Submitted!', style: TextStyle(color: Colors.white, fontSize: 28, fontWeight: FontWeight.bold)),
          const SizedBox(height: 8),
          const Text('Waiting for the host to reveal the correct answer...', style: TextStyle(color: Colors.white60)),
        ],
      ),
    );
  }

  Widget _buildReveal() {
    final isCorrect = _selectedIndex == _correctIndex;
    return Center(
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(
            isCorrect ? Icons.star_rounded : Icons.sentiment_dissatisfied_rounded,
            size: 100,
            color: isCorrect ? Colors.amber : Colors.redAccent,
          ),
          const SizedBox(height: 24),
          Text(
            isCorrect ? '🎉 Correct!' : '😕 Wrong!',
            style: TextStyle(
              color: isCorrect ? Colors.amber : Colors.redAccent,
              fontSize: 36,
              fontWeight: FontWeight.w900,
            ),
          ),
          const SizedBox(height: 8),
          Text(
            'The correct answer was: ${_options.isNotEmpty && _correctIndex != null ? _options[_correctIndex!] : '-'}',
            style: const TextStyle(color: Colors.white70, fontSize: 16),
            textAlign: TextAlign.center,
          ),
        ],
      ),
    );
  }

  Widget _buildEnded() {
    return Center(
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          const Icon(Icons.emoji_events_rounded, size: 100, color: Colors.amber),
          const SizedBox(height: 24),
          const Text('Quiz Ended!', style: TextStyle(color: Colors.white, fontSize: 32, fontWeight: FontWeight.bold)),
          const SizedBox(height: 8),
          const Text('Thanks for playing!', style: TextStyle(color: Colors.white60)),
          const SizedBox(height: 32),
          ElevatedButton(
            onPressed: () => setState(() {
              _joined = false;
              _phase = 'lobby';
              _codeCtrl.clear();
            }),
            style: ElevatedButton.styleFrom(
              backgroundColor: const Color(0xFF7c3aed),
              padding: const EdgeInsets.symmetric(horizontal: 32, vertical: 16),
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
            ),
            child: const Text('Back to Home', style: TextStyle(color: Colors.white)),
          ),
        ],
      ),
    );
  }
}
