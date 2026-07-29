import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'dart:convert';
import 'package:http/http.dart' as http;
import 'package:web_socket_channel/web_socket_channel.dart';
import 'package:app/features/auth/providers/auth_provider.dart';
import 'package:app/features/auth/screens/login_screen.dart';
import 'package:app/features/home/screens/navigator_screen.dart';
import 'package:app/features/clubs/screens/clubs_screen.dart';
import 'package:app/features/communication/screens/qna_screen.dart';
import 'package:app/features/quiz/screens/quiz_screen.dart';
import 'package:app/features/communication/screens/announcements_screen.dart';
import 'package:app/features/feedback/screens/feedback_screen.dart';
import 'package:app/features/auth/screens/change_password_screen.dart';
import 'package:app/core/theme.dart';
import 'package:app/core/api_config.dart';

void main() {
  runApp(
    MultiProvider(
      providers: [
        ChangeNotifierProvider(create: (_) => AuthProvider()),
      ],
      child: const MyApp(),
    ),
  );
}

class MyApp extends StatelessWidget {
  const MyApp({Key? key}) : super(key: key);

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'Silicon Induction',
      theme: AppTheme.lightTheme,
      initialRoute: '/login',
      routes: {
        '/login': (context) => LoginScreen(),
        '/home': (context) => const HomeScreen(),
      },
      debugShowCheckedModeBanner: false,
    );
  }
}

class HomeScreen extends StatefulWidget {
  const HomeScreen({Key? key}) : super(key: key);
  @override
  _HomeScreenState createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  int _currentIndex = 0;
  final String currentAppVersion = "1.0.1"; // Hardcoded for demo
  WebSocketChannel? _channel;
  
  final List<Widget> _screens = [
    const Center(child: Text('Dashboard Coming Soon')),
    const NavigatorScreen(),
    const ClubsScreen(),
  ];

  @override
  void initState() {
    super.initState();
    _checkForUpdates();
    _connectNotifications();
  }

  void _connectNotifications() {
    _channel = WebSocketChannel.connect(Uri.parse('${ApiConfig.wsBaseUrl}/ws'));
    _channel?.stream.listen((message) {
      final data = jsonDecode(message);
      if (data['type'] == 'system_notification') {
        if (!mounted) return;
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Row(
              children: [
                const Icon(Icons.notifications_active, color: Colors.white),
                const SizedBox(width: 12),
                Expanded(child: Text(data['message'], style: const TextStyle(fontWeight: FontWeight.bold))),
              ],
            ),
            backgroundColor: const Color(0xFF002D62),
            behavior: SnackBarBehavior.floating,
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
            duration: const Duration(seconds: 5),
          )
        );
      }
    });
  }

  @override
  void dispose() {
    _channel?.sink.close();
    super.dispose();
  }

  Future<void> _checkForUpdates() async {
    try {
      final response = await http.get(Uri.parse('${ApiConfig.baseUrl}/api/system/version'));
      if (response.statusCode == 200) {
        final data = jsonDecode(response.body);
        final latestVersion = data['latest_version'];
        
        if (latestVersion != currentAppVersion) {
          if (!mounted) return;
          showDialog(
            context: context,
            barrierDismissible: false,
            builder: (context) => AlertDialog(
              title: const Text('Update Available! 🎉'),
              content: Text('A new version ($latestVersion) is available.\n\n${data['release_notes']}\n\nPlease update to continue enjoying the Silicon Induction app.'),
              actions: [
                TextButton(
                  onPressed: () => Navigator.pop(context), // Allow dismiss for dev
                  child: const Text('Later', style: TextStyle(color: Colors.grey)),
                ),
                ElevatedButton(
                  onPressed: () {
                    // In production, use url_launcher to open data['download_url']
                    ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Opening App Store...')));
                    Navigator.pop(context);
                  },
                  style: ElevatedButton.styleFrom(backgroundColor: const Color(0xFF002D62)),
                  child: const Text('Update Now', style: TextStyle(color: Colors.white)),
                ),
              ],
            )
          );
        }
      }
    } catch (e) {
      // Silently ignore network errors during version check
    }
  }

  @override
  Widget build(BuildContext context) {
    final isGuest = Provider.of<AuthProvider>(context).user?.role == 'guest';

    return Scaffold(
      appBar: AppBar(
        title: Row(
          children: [
            Image.asset('assets/images/silicon.png', height: 32, color: Colors.white),
            const SizedBox(width: 8),
            const Text('Silicon Induction'),
          ],
        )
      ),
      drawer: Drawer(
        child: ListView(
          padding: EdgeInsets.zero,
          children: [
            DrawerHeader(
              decoration: const BoxDecoration(color: Color(0xFF002D62)),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Image.asset('assets/images/silicon.png', height: 40, color: Colors.white),
                  const SizedBox(height: 12),
                  const Text('Silicon Menu', style: TextStyle(color: Colors.white, fontSize: 24)),
                ],
              ),
            ),
            if (!isGuest) ...[
              ListTile(
                contentPadding: const EdgeInsets.symmetric(horizontal: 24, vertical: 8),
                leading: const Icon(Icons.question_answer, size: 28),
                title: const Text('Q&A Sessions', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w500)),
                onTap: () {
                  Navigator.pop(context);
                  Navigator.push(context, MaterialPageRoute(builder: (context) => const QnAScreen()));
                },
              ),
              ListTile(
                contentPadding: const EdgeInsets.symmetric(horizontal: 24, vertical: 8),
                leading: const Icon(Icons.quiz, size: 28),
                title: const Text('Live Quiz', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w500)),
                onTap: () {
                  Navigator.pop(context);
                  Navigator.push(context, MaterialPageRoute(builder: (context) => const QuizScreen()));
                },
              ),
            ],
            ListTile(
              contentPadding: const EdgeInsets.symmetric(horizontal: 24, vertical: 8),
              leading: const Icon(Icons.campaign, size: 28),
              title: const Text('Announcements', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w500)),
              onTap: () {
                Navigator.pop(context);
                Navigator.push(context, MaterialPageRoute(builder: (context) => const AnnouncementsScreen()));
              },
            ),
            if (!isGuest)
              ListTile(
                contentPadding: const EdgeInsets.symmetric(horizontal: 24, vertical: 8),
                leading: const Icon(Icons.feedback, size: 28),
                title: const Text('Feedback / Anti-Ragging', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w500)),
                onTap: () {
                  Navigator.pop(context);
                  Navigator.push(context, MaterialPageRoute(builder: (context) => const FeedbackScreen()));
                },
              ),
            if (!isGuest)
              ListTile(
                contentPadding: const EdgeInsets.symmetric(horizontal: 24, vertical: 8),
                leading: const Icon(Icons.lock, size: 28),
                title: const Text('Change Password', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w500)),
                onTap: () {
                  Navigator.pop(context);
                  Navigator.push(context, MaterialPageRoute(builder: (context) => const ChangePasswordScreen()));
                },
              ),
            ListTile(
              leading: const Icon(Icons.logout),
              title: const Text('Logout'),
              onTap: () {
                Provider.of<AuthProvider>(context, listen: false).logout();
                Navigator.pushReplacementNamed(context, '/login');
              },
            ),
          ],
        ),
      ),
      body: _screens[_currentIndex],
      bottomNavigationBar: BottomNavigationBar(
        currentIndex: _currentIndex,
        onTap: (index) => setState(() => _currentIndex = index),
        items: const [
          BottomNavigationBarItem(icon: Icon(Icons.dashboard), label: 'Home'),
          BottomNavigationBarItem(icon: Icon(Icons.map), label: 'Navigate'),
          BottomNavigationBarItem(icon: Icon(Icons.group), label: 'Clubs'),
        ],
      ),
    );
  }
}
