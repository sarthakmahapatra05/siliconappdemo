import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:http/http.dart' as http;
import 'dart:convert';
import 'package:app/core/api_config.dart';
import 'package:app/features/auth/providers/auth_provider.dart';
import 'package:app/features/communication/screens/qna_screen.dart';
import 'package:app/features/communication/screens/announcements_screen.dart';
import 'package:app/features/quiz/screens/quiz_screen.dart';
import 'package:app/features/clubs/screens/clubs_screen.dart';
import 'package:app/features/attendx/screens/attendx_scanner.dart';
import 'package:app/features/attendx/screens/teacher_attendx_screen.dart';
import 'package:app/features/home/screens/placeholder_screen.dart';
class DashboardScreen extends StatefulWidget {
  const DashboardScreen({Key? key}) : super(key: key);

  @override
  State<DashboardScreen> createState() => _DashboardScreenState();
}

class _DashboardScreenState extends State<DashboardScreen> {
  String _introText = 'Silicon University (formerly known as Silicon Institute of Technology, Bhubaneswar) combines a commitment to providing the best engineering education with supporting India’s development in science and technology through rigorous academic programs, promoting fundamental and applied research, and fostering innovation and entrepreneurship.\n\nFounded in 2001 in the eastern state of Odisha, India, SiliconTech, the engineering institute of Silicon University, is known for its community of reputed and dedicated faculty, bright and talented students, and effective administration and support staff.';
  bool _isLoading = true;

  @override
  void initState() {
    super.initState();
    _fetchIntroText();
  }

  Future<void> _fetchIntroText() async {
    try {
      final response = await http.get(Uri.parse('${ApiConfig.baseUrl}/api/cms/home-intro'));
      if (response.statusCode == 200) {
        final data = json.decode(response.body);
        if (data['text'] != null && mounted) {
          setState(() {
            _introText = data['text'];
          });
        }
      }
    } catch (e) {
      debugPrint('Failed to fetch home intro: $e');
    } finally {
      if (mounted) {
        setState(() {
          _isLoading = false;
        });
      }
    }
  }

  Future<void> _updateIntroText(String newText) async {
    final auth = Provider.of<AuthProvider>(context, listen: false);
    final token = await auth.getToken();
    if (token == null) return;

    try {
      final response = await http.post(
        Uri.parse('${ApiConfig.baseUrl}/api/cms/home-intro'),
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer $token',
        },
        body: json.encode({'text': newText}),
      );
      if (response.statusCode == 200) {
        if (mounted) {
          setState(() {
            _introText = newText;
          });
          ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Intro text updated successfully')));
        }
      } else {
        throw Exception('Failed to update intro');
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Error updating intro: $e')));
      }
    }
  }

  void _showEditDialog() {
    final controller = TextEditingController(text: _introText);
    showDialog(
      context: context,
      builder: (context) {
        return AlertDialog(
          title: const Text('Edit Intro Text'),
          content: SizedBox(
            width: double.maxFinite,
            child: TextField(
              controller: controller,
              maxLines: null,
              decoration: const InputDecoration(
                border: OutlineInputBorder(),
                hintText: 'Enter about institute text...',
              ),
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(context),
              child: const Text('Cancel'),
            ),
            ElevatedButton(
              onPressed: () {
                Navigator.pop(context);
                _updateIntroText(controller.text);
              },
              child: const Text('Save'),
            ),
          ],
        );
      },
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: const Color(0xFFF8FAFC),
      body: SingleChildScrollView(
        child: Column(
          children: [
            _buildHeroSection(context),
            Transform.translate(
              offset: const Offset(0, -40),
              child: Container(
                width: double.infinity,
                decoration: const BoxDecoration(
                  color: Color(0xFFF8FAFC),
                  borderRadius: BorderRadius.only(
                    topLeft: Radius.circular(40),
                    topRight: Radius.circular(40),
                  ),
                ),
                child: Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 20.0, vertical: 32.0),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      _buildScheduleBanner(context),
                      const SizedBox(height: 32),
                      _buildQuickAccessGrid(context),
                      const SizedBox(height: 32),
                      _buildIntroText(context),
                      const SizedBox(height: 32),
                      _buildAtAGlance(),
                      const SizedBox(height: 32),
                      _buildVisionMission(),
                      const SizedBox(height: 32),
                      _buildAcademicPrograms(),
                      const SizedBox(height: 32),
                      _buildCampusFacilities(),
                      const SizedBox(height: 32),
                      _buildClubs(),
                      const SizedBox(height: 32),
                      _buildPlacements(),
                      const SizedBox(height: 32),
                      _buildCodeOfConduct(),
                      const SizedBox(height: 32),
                      _buildDigitalServices(),
                      const SizedBox(height: 32),
                      _buildSafety(),
                      const SizedBox(height: 32),
                      _buildTips(),
                      const SizedBox(height: 32),
                      _buildContact(),
                      const SizedBox(height: 40),
                    ],
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildHeroSection(BuildContext context) {
    return Stack(
      children: [
        Container(
          height: 320,
          width: double.infinity,
          decoration: const BoxDecoration(
            image: DecorationImage(
              image: AssetImage('assets/images/background image.jpg'),
              fit: BoxFit.cover,
            ),
          ),
        ),
        Container(
          height: 320,
          width: double.infinity,
          decoration: BoxDecoration(
            gradient: LinearGradient(
              begin: Alignment.topCenter,
              end: Alignment.bottomCenter,
              colors: [
                Colors.black.withOpacity(0.1),
                const Color(0xFF002D62).withOpacity(0.85),
              ],
            ),
          ),
        ),
        Positioned(
          bottom: 70,
          left: 24,
          right: 24,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                decoration: BoxDecoration(
                  color: Colors.white.withOpacity(0.2),
                  borderRadius: BorderRadius.circular(20),
                  border: Border.all(color: Colors.white.withOpacity(0.4)),
                ),
                child: const Text(
                  'ESTD. 2001',
                  style: TextStyle(color: Colors.white, fontWeight: FontWeight.bold, letterSpacing: 1.5, fontSize: 12),
                ),
              ),
              const SizedBox(height: 12),
              const Text(
                'Welcome to\nSilicon University',
                style: TextStyle(
                  color: Colors.white,
                  fontSize: 32,
                  fontWeight: FontWeight.w900,
                  height: 1.2,
                  letterSpacing: 0.5,
                ),
              ),
              const SizedBox(height: 8),
              const Text(
                'Beyond Teaching...',
                style: TextStyle(
                  color: Colors.white70,
                  fontSize: 18,
                  fontStyle: FontStyle.italic,
                  fontWeight: FontWeight.w600,
                ),
              ),
            ],
          ),
        ),
      ],
    );
  }

  Widget _buildSectionTitle(String title, IconData icon) {
    return Row(
      children: [
        Container(
          padding: const EdgeInsets.all(6),
          decoration: BoxDecoration(
            color: const Color(0xFFEEF3FF),
            borderRadius: BorderRadius.circular(8),
          ),
          child: Icon(icon, color: const Color(0xFF002D62), size: 18),
        ),
        const SizedBox(width: 10),
        Expanded(
          child: Text(
            title,
            style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w700, color: Color(0xFF0F172A)),
          ),
        ),
      ],
    );
  }

  Widget _buildScheduleBanner(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
      decoration: BoxDecoration(
        color: const Color(0xFFEEF3FF),
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: const Color(0xFFE2E8F0)),
      ),
      child: Row(
        children: [
          Container(
            padding: const EdgeInsets.all(8),
            decoration: const BoxDecoration(
              color: Colors.white,
              shape: BoxShape.circle,
            ),
            child: const Icon(Icons.calendar_today, color: Color(0xFF002D62), size: 20),
          ),
          const SizedBox(width: 12),
          const Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('Induction Day 2 schedule updated', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w700, color: Color(0xFF0F172A))),
                SizedBox(height: 2),
                Text('Check the schedule for changes.', style: TextStyle(fontSize: 13, color: Color(0xFF475569))),
              ],
            ),
          ),
          const Icon(Icons.chevron_right, color: Color(0xFF94A3B8)),
        ],
      ),
    );
  }

  Widget _buildQuickAccessGrid(BuildContext context) {
    final role = Provider.of<AuthProvider>(context, listen: false).user?.role;
    final items = [
      {'icon': Icons.menu_book_rounded, 'label': 'Learn', 'route': () => Navigator.push(context, MaterialPageRoute(builder: (_) => const PlaceholderScreen(title: 'Learn', icon: Icons.menu_book_rounded)))},
      {'icon': Icons.map_rounded, 'label': 'Campus', 'route': () => Navigator.push(context, MaterialPageRoute(builder: (_) => const PlaceholderScreen(title: 'Campus Map', icon: Icons.map_rounded)))},
      {'icon': Icons.forum_rounded, 'label': 'Live Q&A', 'route': () => Navigator.push(context, MaterialPageRoute(builder: (_) => const QnAScreen()))},
      {'icon': Icons.message_rounded, 'label': 'Messages', 'route': () => Navigator.push(context, MaterialPageRoute(builder: (_) => const PlaceholderScreen(title: 'Messages', icon: Icons.message_rounded)))},
      {'icon': Icons.campaign_rounded, 'label': 'Announcements', 'route': () => Navigator.push(context, MaterialPageRoute(builder: (_) => const AnnouncementsScreen()))},
      {'icon': Icons.quiz_rounded, 'label': 'Live Quiz', 'route': () => Navigator.push(context, MaterialPageRoute(builder: (_) => const QuizScreen()))},
      {'icon': Icons.group_rounded, 'label': 'Clubs', 'route': () => Navigator.push(context, MaterialPageRoute(builder: (_) => const ClubsScreen()))},
      {'icon': Icons.source_rounded, 'label': 'Resources', 'route': () => Navigator.push(context, MaterialPageRoute(builder: (_) => const PlaceholderScreen(title: 'Resources', icon: Icons.source_rounded)))},
      if (role != null && role != 'guest') {'icon': Icons.qr_code_scanner_rounded, 'label': 'AttendX', 'route': () {
        if (role == 'teacher' || role == 'admin' || role == 'developer') {
          Navigator.push(context, MaterialPageRoute(builder: (_) => const TeacherAttendXScreen()));
        } else {
          Navigator.push(context, MaterialPageRoute(builder: (_) => const AttendXScanner()));
        }
      }},
      {'icon': Icons.help_outline_rounded, 'label': 'Help Desk', 'route': () => Navigator.push(context, MaterialPageRoute(builder: (_) => const PlaceholderScreen(title: 'Help Desk', icon: Icons.help_outline_rounded)))},
    ];
    
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const Text('Quick Access', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700, color: Color(0xFF0F172A))),
        const SizedBox(height: 16),
        GridView.builder(
          shrinkWrap: true,
          physics: const NeverScrollableScrollPhysics(),
          gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
            crossAxisCount: 5,
            mainAxisSpacing: 16,
            crossAxisSpacing: 8,
            childAspectRatio: 0.75,
          ),
          itemCount: items.length,
          itemBuilder: (context, index) {
            return GestureDetector(
              onTap: items[index]['route'] as VoidCallback,
              child: Column(
                children: [
                  Container(
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(
                      color: Colors.white,
                      borderRadius: BorderRadius.circular(12),
                      border: Border.all(color: const Color(0xFFE2E8F0)),
                    ),
                    child: Icon(items[index]['icon'] as IconData, color: const Color(0xFF002D62), size: 24),
                  ),
                  const SizedBox(height: 8),
                  Text(
                    items[index]['label'] as String,
                    style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: Color(0xFF475569)),
                    textAlign: TextAlign.center,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                  ),
                ],
              ),
            );
          },
        ),
      ],
    );
  }

  Widget _buildBullet(String text) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 12.0),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Container(
            margin: const EdgeInsets.only(top: 6, right: 12),
            width: 6,
            height: 6,
            decoration: const BoxDecoration(color: Color(0xFF002D62), shape: BoxShape.circle),
          ),
          Expanded(
            child: Text(
              text,
              style: const TextStyle(fontSize: 15, color: Color(0xFF475569), height: 1.5),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildCard({required Widget child}) {
    return Container(
      width: double.infinity,
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: const Color(0xFFE2E8F0)),
      ),
      padding: const EdgeInsets.all(24.0),
      child: child,
    );
  }

  Widget _buildIntroText(BuildContext context) {
    final role = Provider.of<AuthProvider>(context).user?.role;
    final canEdit = role == 'admin' || role == 'developer';

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        if (canEdit)
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              const Expanded(
                child: Text(
                  'About the Institute',
                  style: TextStyle(fontSize: 22, fontWeight: FontWeight.bold, color: Color(0xFF0F172A)),
                ),
              ),
              IconButton(
                icon: const Icon(Icons.edit, color: Color(0xFF002D62)),
                onPressed: _showEditDialog,
                tooltip: 'Edit Intro Text',
              ),
            ],
          ),
        if (canEdit) const SizedBox(height: 12),
        _isLoading
            ? const Center(child: CircularProgressIndicator())
            : Text(
                _introText,
                style: const TextStyle(fontSize: 16, height: 1.6, color: Color(0xFF334155)),
              ),
      ],
    );
  }

  Widget _buildAtAGlance() {
    return _buildCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _buildSectionTitle('At a Glance', Icons.auto_awesome),
          const SizedBox(height: 24),
          LayoutBuilder(
            builder: (context, constraints) {
              return Wrap(
                spacing: 16,
                runSpacing: 16,
                children: [
                  _buildGlanceItem(Icons.location_on_rounded, 'Location', 'Silicon Hills, BBSR', constraints.maxWidth / 2 - 8),
                  _buildGlanceItem(Icons.school_rounded, 'Established', '2001', constraints.maxWidth / 2 - 8),
                  _buildGlanceItem(Icons.account_balance_rounded, 'Status', 'University (2024)', constraints.maxWidth / 2 - 8),
                  _buildGlanceItem(Icons.group_rounded, 'Students', '3,300+', constraints.maxWidth / 2 - 8),
                  _buildGlanceItem(Icons.person_rounded, 'Faculty', '170+', constraints.maxWidth / 2 - 8),
                  _buildGlanceItem(Icons.science_rounded, 'Laboratories', '59+', constraints.maxWidth / 2 - 8),
                ],
              );
            },
          ),
        ],
      ),
    );
  }

  Widget _buildGlanceItem(IconData icon, String title, String value, double width) {
    return Container(
      width: width,
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: const Color(0xFFF1F5F9),
        borderRadius: BorderRadius.circular(16),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(icon, size: 28, color: const Color(0xFF002D62)),
          const SizedBox(height: 12),
          Text(title, style: const TextStyle(fontSize: 13, color: Color(0xFF64748B), fontWeight: FontWeight.w600)),
          const SizedBox(height: 4),
          Text(value, style: const TextStyle(fontSize: 15, fontWeight: FontWeight.bold, color: Color(0xFF0F172A))),
        ],
      ),
    );
  }

  Widget _buildVisionMission() {
    return _buildCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _buildSectionTitle('Vision & Mission', Icons.track_changes_rounded),
          const SizedBox(height: 20),
          const Text('Vision', style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold, color: Color(0xFF002D62))),
          const SizedBox(height: 8),
          const Text(
            'To become a globally recognized university that fosters innovation, research, entrepreneurship, and lifelong learning while creating socially responsible professionals.',
            style: TextStyle(fontSize: 15, height: 1.6, color: Color(0xFF475569)),
          ),
          const SizedBox(height: 24),
          const Text('Mission', style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold, color: Color(0xFF002D62))),
          const SizedBox(height: 12),
          _buildBullet('Deliver quality education through modern teaching methodologies.'),
          _buildBullet('Promote research, innovation, and entrepreneurship.'),
          _buildBullet('Develop industry-ready professionals with strong ethical values.'),
          _buildBullet('Encourage interdisciplinary learning and collaboration.'),
          _buildBullet('Contribute to society through technology and sustainable development.'),
        ],
      ),
    );
  }

  Widget _buildAcademicPrograms() {
    return _buildCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _buildSectionTitle('Academic Programs', Icons.menu_book_rounded),
          const SizedBox(height: 24),
          
          // Undergraduate Programs
          Row(
            children: [
              const Icon(Icons.school, size: 20, color: Color(0xFF002D62)),
              const SizedBox(width: 8),
              const Expanded(child: Text('Undergraduate Programs (4 Years)', style: TextStyle(fontSize: 17, fontWeight: FontWeight.bold, color: Color(0xFF002D62)))),
            ],
          ),
          const SizedBox(height: 12),
          Wrap(
            spacing: 10,
            runSpacing: 10,
            children: [
              'B.Tech Electronics Eng. (VLSI Design & Tech)',
              'B.Tech Computer Science & Eng. (CSE)',
              'B.Tech Electronics & Comm. Eng. (ECE)',
              'B.Tech Electrical & Electronics Eng. (EEE)',
              'B.Tech Electronics & Instrumentation Eng. (EIE)',
            ].map((e) => Container(
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
              decoration: BoxDecoration(
                color: const Color(0xFFF1F5F9),
                border: Border.all(color: const Color(0xFFE2E8F0)),
                borderRadius: BorderRadius.circular(20),
              ),
              child: Text(e, style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: Color(0xFF334155))),
            )).toList(),
          ),
          
          const SizedBox(height: 28),
          
          // Postgraduate Programs
          Row(
            children: [
              const Icon(Icons.workspace_premium, size: 20, color: Color(0xFF002D62)),
              const SizedBox(width: 8),
              const Expanded(child: Text('Postgraduate Programs (2 Years)', style: TextStyle(fontSize: 17, fontWeight: FontWeight.bold, color: Color(0xFF002D62)))),
            ],
          ),
          const SizedBox(height: 12),
          Wrap(
            spacing: 10,
            runSpacing: 10,
            children: [
              'M.Tech Computer Science & Eng. (CSE)',
              'M.Tech Electronics & Comm. Eng. (ECE)',
              'M.Tech Power Eng. & Energy Systems (PE & ES)',
              'M.Sc. Data Science',
              'Master in Computer Applications (MCA)',
              'M.Sc. Molecular Medicine',
              'M.Sc. (VLSI)',
              'M.Sc. (Embedded Electronics & IoT)',
              'M.Sc. Digital Healthcare Systems & Management (DHSM)',
            ].map((e) => Container(
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
              decoration: BoxDecoration(
                color: const Color(0xFFF1F5F9),
                border: Border.all(color: const Color(0xFFE2E8F0)),
                borderRadius: BorderRadius.circular(20),
              ),
              child: Text(e, style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: Color(0xFF334155))),
            )).toList(),
          ),
        ],
      ),
    );
  }

  Widget _buildCampusFacilities() {
    return _buildCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _buildSectionTitle('Campus Facilities', Icons.domain_rounded),
          const SizedBox(height: 20),
          _buildFacilityItem(Icons.local_library_rounded, 'Central Library', 'Modern library with digital resources and e-learning facilities.'),
          _buildFacilityItem(Icons.computer_rounded, 'Laboratories', 'State-of-the-art labs equipped with modern hardware and software.'),
          _buildFacilityItem(Icons.wifi_rounded, 'Smart Campus', 'High-speed Wi-Fi, smart classrooms, ERP services, and digital learning.'),
          _buildFacilityItem(Icons.home_work_rounded, 'Hostels', 'Secure accommodation, dining facilities, and recreational spaces.'),
          _buildFacilityItem(Icons.restaurant_rounded, 'Cafeteria', 'Multiple food outlets serving hygienic and affordable meals.'),
          _buildFacilityItem(Icons.local_hospital_rounded, 'Medical Support', 'Basic healthcare services and emergency assistance.'),
          _buildFacilityItem(Icons.directions_bus_rounded, 'Transportation', 'Bus services connecting major parts of Bhubaneswar.'),
        ],
      ),
    );
  }

  Widget _buildFacilityItem(IconData icon, String title, String desc) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 20.0),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              color: const Color(0xFFF1F5F9),
              borderRadius: BorderRadius.circular(14),
            ),
            child: Icon(icon, size: 24, color: const Color(0xFF002D62)),
          ),
          const SizedBox(width: 16),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(title, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold, color: Color(0xFF0F172A))),
                const SizedBox(height: 6),
                Text(desc, style: const TextStyle(fontSize: 14, color: Color(0xFF475569), height: 1.4)),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildClubs() {
    return _buildCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _buildSectionTitle('Student Clubs', Icons.groups_rounded),
          const SizedBox(height: 20),
          Wrap(
            spacing: 10,
            runSpacing: 10,
            children: [
              'IEEE Student Branch', 'ISTE Student Chapter', 'GDG', 
              'Silicon Innovation and Promotion Cell', 'SWITCH', 'Entrepreneurship development cell',
              'Silicon Photography Club(SPC)', 'CSS', 'Meta Academics Cell', 'NSS'
            ].map((e) => Container(
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
              decoration: BoxDecoration(
                color: const Color(0xFF002D62),
                borderRadius: BorderRadius.circular(20),
              ),
              child: Text(e, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.bold, color: Colors.white)),
            )).toList(),
          ),
        ],
      ),
    );
  }

  Widget _buildPlacements() {
    return _buildCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _buildSectionTitle('Placements & Career', Icons.work_rounded),
          const SizedBox(height: 16),
          const Text('The Career Development Cell supports students through:', style: TextStyle(fontSize: 15, color: Color(0xFF475569))),
          const SizedBox(height: 16),
          _buildBullet('Internship Opportunities & Placement Training'),
          _buildBullet('Mock Interviews & Resume Building'),
          _buildBullet('Aptitude Training & Industry Workshops'),
          _buildBullet('Career Guidance Sessions'),
        ],
      ),
    );
  }

  Widget _buildCodeOfConduct() {
    return _buildCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _buildSectionTitle('Code of Conduct', Icons.gavel_rounded),
          const SizedBox(height: 16),
          _buildBullet('Maintain discipline and professionalism.'),
          _buildBullet('Attend classes regularly.'),
          _buildBullet('Respect faculty, staff, and fellow students.'),
          _buildBullet('Follow academic integrity.'),
          _buildBullet('Wear the prescribed ID card while on campus.'),
          _buildBullet('Protect university property.'),
          _buildBullet('Maintain a clean and inclusive campus environment.'),
        ],
      ),
    );
  }

  Widget _buildDigitalServices() {
    return _buildCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _buildSectionTitle('Digital Services', Icons.devices_rounded),
          const SizedBox(height: 20),
          Wrap(
            spacing: 10,
            runSpacing: 10,
            children: [
              'Student ERP Portal', 'Attendance', 'Timetable', 
              'Exam Schedule', 'Academic Calendar', 'Course Materials',
              'Fee Payment', 'Notices', 'Assignments', 'Result Portal'
            ].map((e) => Container(
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
              decoration: BoxDecoration(
                color: const Color(0xFFF1F5F9),
                border: Border.all(color: const Color(0xFFE2E8F0)),
                borderRadius: BorderRadius.circular(20),
              ),
              child: Text(e, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: Color(0xFF0F172A))),
            )).toList(),
          ),
        ],
      ),
    );
  }

  Widget _buildSafety() {
    return _buildCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _buildSectionTitle('Safety & Support', Icons.health_and_safety_rounded),
          const SizedBox(height: 16),
          _buildBullet('Anti-Ragging Committee'),
          _buildBullet('Student Counseling Services'),
          _buildBullet('Women Grievance Cell & Internal Complaints Committee (ICC)'),
          _buildBullet('Security Services & Medical Assistance'),
        ],
      ),
    );
  }

  Widget _buildTips() {
    return _buildCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _buildSectionTitle('Tips for Freshers', Icons.emoji_objects_rounded),
          const SizedBox(height: 16),
          _buildBullet('Attend every induction session.'),
          _buildBullet('Explore clubs and student communities.'),
          _buildBullet('Connect with seniors and mentors.'),
          _buildBullet('Learn your academic timetable and campus locations.'),
          _buildBullet('Participate in hackathons, workshops, and technical events.'),
          _buildBullet('Maintain a balance between academics and extracurricular activities.'),
          _buildBullet('Start building your resume from the first year.'),
        ],
      ),
    );
  }

  Widget _buildContact() {
    return _buildCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _buildSectionTitle('Contact Information', Icons.support_agent_rounded),
          const SizedBox(height: 16),
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              color: const Color(0xFF002D62).withOpacity(0.05),
              borderRadius: BorderRadius.circular(16),
            ),
            child: Row(
              children: [
                const Icon(Icons.location_city_rounded, color: Color(0xFF002D62), size: 32),
                const SizedBox(width: 16),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: const [
                      Text(
                        'Silicon University,\nSilicon Hills, Patia,\nBhubaneswar- 751024\nOdisha, India.',
                        style: TextStyle(fontSize: 14, height: 1.5, fontWeight: FontWeight.w600, color: Color(0xFF0F172A)),
                      ),
                      SizedBox(height: 12),
                      Text(
                        'Phone: 9937289499/ 06742725448\nEmail: info@silicon.ac.in',
                        style: TextStyle(fontSize: 14, height: 1.5, fontWeight: FontWeight.w500, color: Color(0xFF002D62)),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 24),
          const Text('Support Desks:', style: TextStyle(fontSize: 15, color: Color(0xFF64748B), fontWeight: FontWeight.bold)),
          const SizedBox(height: 12),
          _buildBullet('Admissions Office'),
          _buildBullet('Student Affairs Office'),
          _buildBullet('Examination Cell'),
          _buildBullet('Training & Placement Cell'),
          _buildBullet('IT Helpdesk'),
        ],
      ),
    );
  }
}
