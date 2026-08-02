import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'dart:convert';
import 'package:http/http.dart' as http;
import 'package:web_socket_channel/web_socket_channel.dart';
import 'package:app/features/auth/providers/auth_provider.dart';
import 'package:app/features/auth/screens/splash_screen.dart';
import 'package:app/features/auth/screens/login_screen.dart';
import 'package:app/features/home/screens/navigator_screen.dart';
import 'package:app/features/home/screens/dashboard_screen.dart';
import 'package:app/features/communication/screens/qna_screen.dart';
import 'package:app/features/quiz/screens/quiz_screen.dart';
import 'package:app/features/communication/screens/announcements_screen.dart';
import 'package:app/features/feedback/screens/feedback_screen.dart';
import 'package:app/features/auth/screens/change_password_screen.dart';
import 'package:app/features/profile/screens/profile_screen.dart';
import 'package:app/features/attendx/screens/attendx_scanner.dart';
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
      initialRoute: '/splash',
      routes: {
        '/splash': (context) => const SplashScreen(),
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

  Widget _buildDrawerItem(BuildContext context, IconData icon, String title, Widget screen) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 8.0),
      child: ListTile(
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
        tileColor: Colors.white,
        leading: Icon(icon, color: const Color(0xFF002D62)),
        title: Text(title, style: const TextStyle(fontWeight: FontWeight.w600, color: Color(0xFF0F172A))),
        trailing: const Icon(Icons.chevron_right, color: Colors.black26),
        onTap: () {
          Navigator.pop(context);
          Navigator.push(context, MaterialPageRoute(builder: (context) => screen));
        },
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final user = Provider.of<AuthProvider>(context).user;
    final isGuest = user == null || user.role == 'guest' || user.role == null;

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
        backgroundColor: Colors.grey.shade50,
        child: Column(
          children: [
            Container(
              width: double.infinity,
              padding: const EdgeInsets.only(top: 60, left: 24, right: 24, bottom: 30),
              decoration: const BoxDecoration(
                gradient: LinearGradient(
                  colors: [Color(0xFF002D62), Color(0xFF00408A)],
                  begin: Alignment.topLeft,
                  end: Alignment.bottomRight,
                ),
                borderRadius: BorderRadius.only(bottomRight: Radius.circular(40)),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Container(
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(
                      color: Colors.white.withOpacity(0.15),
                      borderRadius: BorderRadius.circular(16),
                    ),
                    child: Image.asset('assets/images/silicon.png', height: 40, color: Colors.white),
                  ),
                  const SizedBox(height: 24),
                  const Text('Silicon Induction', style: TextStyle(color: Colors.white, fontSize: 24, fontWeight: FontWeight.bold, letterSpacing: 0.5)),
                  const SizedBox(height: 4),
                  const Text('Class of 2026', style: TextStyle(color: Colors.blueAccent, fontSize: 16, fontWeight: FontWeight.w600)),
                ],
              ),
            ),
            const SizedBox(height: 16),
            Expanded(
              child: ListView(
                padding: const EdgeInsets.symmetric(horizontal: 12),
                children: [
                  if (!isGuest) _buildDrawerItem(context, Icons.question_answer_rounded, 'Q&A Sessions', const QnAScreen()),
                  if (!isGuest) _buildDrawerItem(context, Icons.quiz_rounded, 'Live Quiz', const QuizScreen()),
                  _buildDrawerItem(context, Icons.campaign_rounded, 'Announcements', const AnnouncementsScreen()),
                  if (!isGuest) _buildDrawerItem(context, Icons.feedback_rounded, 'Feedback', const FeedbackScreen()),
                  if (!isGuest) _buildDrawerItem(context, Icons.lock_rounded, 'Change Password', const ChangePasswordScreen()),
                  const Divider(height: 32, thickness: 1, color: Colors.black12),
                  ListTile(
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                    leading: const Icon(Icons.logout_rounded, color: Colors.redAccent),
                    title: const Text('Logout', style: TextStyle(color: Colors.redAccent, fontWeight: FontWeight.bold)),
                    onTap: () {
                      Provider.of<AuthProvider>(context, listen: false).logout();
                      Navigator.pushReplacementNamed(context, '/login');
                    },
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
      body: Builder(builder: (context) {
        final availableScreens = [
          const DashboardScreen(),
          const QnAScreen(),
          if (!isGuest) const AttendXScanner(),
          const NavigatorScreen(),
          const ProfileScreen(),
        ];
        // Ensure index is valid when switching roles dynamically
        final safeIndex = _currentIndex < availableScreens.length ? _currentIndex : 0;
        return availableScreens[safeIndex];
      }),
      bottomNavigationBar: Builder(builder: (context) {
        final availableItems = [
          const BottomNavigationBarItem(icon: Icon(Icons.home_filled), label: 'Home'),
          const BottomNavigationBarItem(icon: Icon(Icons.forum_rounded), label: 'Q&A'),
          if (!isGuest) const BottomNavigationBarItem(icon: Icon(Icons.qr_code_scanner_rounded), label: 'AttendX'),
          const BottomNavigationBarItem(icon: Icon(Icons.map_rounded), label: 'Campus'),
          const BottomNavigationBarItem(icon: Icon(Icons.person_rounded), label: 'Profile'),
        ];
        // Ensure index is valid when switching roles dynamically
        final safeIndex = _currentIndex < availableItems.length ? _currentIndex : 0;
        return BottomNavigationBar(
          currentIndex: safeIndex,
          onTap: (index) => setState(() => _currentIndex = index),
          type: BottomNavigationBarType.fixed,
          selectedItemColor: const Color(0xFF002D62),
          unselectedItemColor: const Color(0xFF94A3B8),
          selectedLabelStyle: const TextStyle(fontWeight: FontWeight.w700, fontSize: 10),
          unselectedLabelStyle: const TextStyle(fontWeight: FontWeight.w700, fontSize: 10),
          items: availableItems,
        );
      }),
    );
  }
}
