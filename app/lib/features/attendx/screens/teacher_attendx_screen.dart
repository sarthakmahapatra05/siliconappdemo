import 'dart:async';
import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;
import 'package:qr_flutter/qr_flutter.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:app/core/api_config.dart';
import 'package:app/core/theme.dart';

// ─── Entry point ────────────────────────────────────────────────────────────

class TeacherAttendXScreen extends StatefulWidget {
  const TeacherAttendXScreen({super.key});

  @override
  State<TeacherAttendXScreen> createState() => _TeacherAttendXScreenState();
}

class _TeacherAttendXScreenState extends State<TeacherAttendXScreen> {
  // Session creation form
  final _labelCtrl = TextEditingController(text: 'Induction Session');
  int _windowMinutes = 10;
  int _refreshSecs = 10;
  bool _feedbackEnabled = true;
  bool _creating = false;

  // Active session state
  String? _sessionId;
  String? _sessionLabel;

  @override
  void dispose() {
    _labelCtrl.dispose();
    super.dispose();
  }

  Future<void> _createSession() async {
    setState(() => _creating = true);
    try {
      final prefs = await SharedPreferences.getInstance();
      final token = prefs.getString('token') ?? '';

      final res = await http.post(
        Uri.parse('${ApiConfig.baseUrl}/api/attendx/sessions'),
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer $token',
        },
        body: jsonEncode({
          'label': _labelCtrl.text.trim().isEmpty ? 'New Session' : _labelCtrl.text.trim(),
          'mode': 'event',
          'window_minutes': _windowMinutes,
          'grace_secs': 3,
          'dispute_window_secs': 300,
          'feedback_enabled': _feedbackEnabled,
        }),
      );

      if (res.statusCode == 200) {
        final data = jsonDecode(res.body);
        if (mounted) {
          setState(() {
            _sessionId = data['session']['id'];
            _sessionLabel = data['session']['label'];
            _creating = false;
          });
        }
      } else {
        if (mounted) {
          final err = jsonDecode(res.body)['error'] ?? 'Failed to create session';
          ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(err)));
          setState(() => _creating = false);
        }
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Network error. Please try again.')));
        setState(() => _creating = false);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppTheme.slateSurface,
      appBar: AppBar(
        title: const Text('AttendX — Teacher'),
        backgroundColor: AppTheme.primaryBlue,
        foregroundColor: Colors.white,
        centerTitle: true,
        elevation: 0,
      ),
      body: _sessionId != null
          ? _AttendXActiveSession(
              sessionId: _sessionId!,
              sessionLabel: _sessionLabel ?? 'Session',
              refreshSecs: _refreshSecs,
              onSessionClosed: () {
                if (mounted) setState(() { _sessionId = null; _sessionLabel = null; });
              },
            )
          : _buildSetupForm(),
    );
  }

  Widget _buildSetupForm() {
    return SingleChildScrollView(
      padding: const EdgeInsets.all(24),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          // Header card
          Container(
            width: double.infinity,
            padding: const EdgeInsets.all(20),
            decoration: BoxDecoration(
              gradient: const LinearGradient(
                colors: [AppTheme.primaryBlue, Color(0xFF1a4a9a)],
                begin: Alignment.topLeft,
                end: Alignment.bottomRight,
              ),
              borderRadius: BorderRadius.circular(16),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: const [
                Icon(Icons.qr_code_2_rounded, color: Colors.white, size: 36),
                SizedBox(height: 10),
                Text('Start Attendance Session', style: TextStyle(color: Colors.white, fontSize: 20, fontWeight: FontWeight.w800)),
                SizedBox(height: 4),
                Text('A rotating QR code will be displayed for students to scan.', style: TextStyle(color: Colors.white70, fontSize: 13, height: 1.4)),
              ],
            ),
          ),
          const SizedBox(height: 28),

          _sectionLabel('Session Label'),
          const SizedBox(height: 8),
          TextField(
            controller: _labelCtrl,
            decoration: InputDecoration(
              hintText: 'e.g. Day 1 Morning Session',
              prefixIcon: const Icon(Icons.label_outline),
              border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
            ),
          ),
          const SizedBox(height: 24),

          _sectionLabel('Session Window'),
          const SizedBox(height: 8),
          _buildSliderCard(
            icon: Icons.timer_outlined,
            label: 'Duration',
            value: '$_windowMinutes minutes',
            child: Slider(
              value: _windowMinutes.toDouble(),
              min: 5,
              max: 60,
              divisions: 11,
              activeColor: AppTheme.primary,
              label: '$_windowMinutes min',
              onChanged: (v) => setState(() => _windowMinutes = v.round()),
            ),
          ),
          const SizedBox(height: 12),
          _buildSliderCard(
            icon: Icons.refresh_rounded,
            label: 'QR Refresh Rate',
            value: 'Every $_refreshSecs seconds',
            child: Slider(
              value: _refreshSecs.toDouble(),
              min: 5,
              max: 30,
              divisions: 5,
              activeColor: AppTheme.primary,
              label: '${_refreshSecs}s',
              onChanged: (v) => setState(() => _refreshSecs = v.round()),
            ),
          ),
          const SizedBox(height: 24),

          _sectionLabel('Options'),
          const SizedBox(height: 8),
          Container(
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: AppTheme.hairline),
            ),
            child: SwitchListTile(
              contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
              title: const Text('Require Feedback', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: AppTheme.slateText)),
              subtitle: const Text('Students must give a rating before their scan is accepted', style: TextStyle(fontSize: 12, color: AppTheme.slateMuted)),
              value: _feedbackEnabled,
              activeColor: AppTheme.primary,
              onChanged: (v) => setState(() => _feedbackEnabled = v),
            ),
          ),
          const SizedBox(height: 32),

          SizedBox(
            width: double.infinity,
            height: 54,
            child: ElevatedButton.icon(
              onPressed: _creating ? null : _createSession,
              icon: _creating
                  ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                  : const Icon(Icons.play_arrow_rounded),
              label: Text(_creating ? 'Starting...' : 'Start Session', style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700)),
              style: ElevatedButton.styleFrom(
                backgroundColor: AppTheme.primaryBlue,
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _sectionLabel(String label) => Text(label, style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w700, color: AppTheme.slateMuted, letterSpacing: 0.5));

  Widget _buildSliderCard({required IconData icon, required String label, required String value, required Widget child}) {
    return Container(
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: AppTheme.hairline),
      ),
      padding: const EdgeInsets.fromLTRB(16, 14, 16, 4),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(icon, size: 16, color: AppTheme.primary),
              const SizedBox(width: 8),
              Text(label, style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: AppTheme.slateText)),
              const Spacer(),
              Text(value, style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w700, color: AppTheme.primary)),
            ],
          ),
          child,
        ],
      ),
    );
  }
}

// ─── Active Session (Rotating QR + Live Stats) ──────────────────────────────

class _AttendXActiveSession extends StatefulWidget {
  final String sessionId;
  final String sessionLabel;
  final int refreshSecs;
  final VoidCallback onSessionClosed;

  const _AttendXActiveSession({
    required this.sessionId,
    required this.sessionLabel,
    required this.refreshSecs,
    required this.onSessionClosed,
  });

  @override
  State<_AttendXActiveSession> createState() => _AttendXActiveSessionState();
}

class _AttendXActiveSessionState extends State<_AttendXActiveSession> with SingleTickerProviderStateMixin {
  String? _qrData;
  int _countdown = 0;
  int _scanCount = 0;
  bool _closing = false;
  String? _token;

  Timer? _refreshTimer;
  Timer? _countdownTimer;

  // Countdown animation controller
  late AnimationController _animCtrl;

  @override
  void initState() {
    super.initState();
    _countdown = widget.refreshSecs;
    _animCtrl = AnimationController(
      vsync: this,
      duration: Duration(seconds: widget.refreshSecs),
    );
    _init();
  }

  Future<void> _init() async {
    final prefs = await SharedPreferences.getInstance();
    _token = prefs.getString('token') ?? '';
    await _fetchQR();
    _startTimers();
    _pollScanCount();
  }

  void _startTimers() {
    _refreshTimer = Timer.periodic(Duration(seconds: widget.refreshSecs), (_) {
      _fetchQR();
      setState(() => _countdown = widget.refreshSecs);
      _animCtrl.forward(from: 0);
    });

    _countdownTimer = Timer.periodic(const Duration(seconds: 1), (_) {
      if (mounted) {
        setState(() {
          if (_countdown > 0) _countdown--;
        });
      }
    });

    _animCtrl.forward(from: 0);
  }

  Future<void> _fetchQR() async {
    try {
      final res = await http.get(
        Uri.parse('${ApiConfig.baseUrl}/api/attendx/generate/${widget.sessionId}'),
        headers: {'Authorization': 'Bearer $_token'},
      );
      if (res.statusCode == 200 && mounted) {
        setState(() {
          _qrData = res.body; // Raw JSON payload — students scan this
        });
      }
    } catch (e) {
      debugPrint('QR fetch error: $e');
    }
  }

  Future<void> _pollScanCount() async {
    // Poll every 5 seconds for scan count
    Timer.periodic(const Duration(seconds: 5), (t) async {
      if (!mounted) { t.cancel(); return; }
      try {
        final res = await http.get(
          Uri.parse('${ApiConfig.baseUrl}/api/attendx/sessions/${widget.sessionId}/stats'),
          headers: {'Authorization': 'Bearer $_token'},
        );
        if (res.statusCode == 200 && mounted) {
          final data = jsonDecode(res.body);
          setState(() => _scanCount = data['success_count'] ?? _scanCount);
        }
      } catch (_) {}
    });
  }

  Future<void> _closeSession() async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
        title: const Text('Close Session?', style: TextStyle(fontWeight: FontWeight.w700)),
        content: const Text('This will end the attendance window. Students will no longer be able to scan.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
          ElevatedButton(
            style: ElevatedButton.styleFrom(backgroundColor: AppTheme.danger),
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Close Session'),
          ),
        ],
      ),
    );

    if (confirmed != true) return;

    setState(() => _closing = true);
    try {
      await http.patch(
        Uri.parse('${ApiConfig.baseUrl}/api/attendx/sessions/${widget.sessionId}/close'),
        headers: {'Authorization': 'Bearer $_token'},
      );
      if (mounted) {
        _refreshTimer?.cancel();
        _countdownTimer?.cancel();
        widget.onSessionClosed();
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Failed to close session')));
        setState(() => _closing = false);
      }
    }
  }

  @override
  void dispose() {
    _refreshTimer?.cancel();
    _countdownTimer?.cancel();
    _animCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        // Status bar
        Container(
          width: double.infinity,
          padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 12),
          color: AppTheme.primaryBlue,
          child: Row(
            children: [
              Container(
                width: 8,
                height: 8,
                decoration: const BoxDecoration(color: Color(0xFF4ADE80), shape: BoxShape.circle),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  widget.sessionLabel,
                  style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w700, fontSize: 14),
                ),
              ),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                decoration: BoxDecoration(
                  color: Colors.white.withValues(alpha: 0.15),
                  borderRadius: BorderRadius.circular(999),
                ),
                child: Row(
                  children: [
                    const Icon(Icons.people_outlined, color: Colors.white, size: 14),
                    const SizedBox(width: 4),
                    Text('$_scanCount Scanned', style: const TextStyle(color: Colors.white, fontSize: 12, fontWeight: FontWeight.w700)),
                  ],
                ),
              ),
            ],
          ),
        ),

        Expanded(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(24),
            child: Column(
              children: [
                // QR Card
                Container(
                  width: double.infinity,
                  padding: const EdgeInsets.all(24),
                  decoration: BoxDecoration(
                    color: Colors.white,
                    borderRadius: BorderRadius.circular(20),
                    border: Border.all(color: AppTheme.hairline),
                    boxShadow: [BoxShadow(color: Colors.black.withValues(alpha: 0.04), blurRadius: 16, offset: const Offset(0, 4))],
                  ),
                  child: Column(
                    children: [
                      const Text('Scan to Mark Attendance', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700, color: AppTheme.slateText)),
                      const SizedBox(height: 4),
                      const Text('Show this to students', style: TextStyle(fontSize: 13, color: AppTheme.slateMuted)),
                      const SizedBox(height: 24),

                      // QR + countdown ring
                      Stack(
                        alignment: Alignment.center,
                        children: [
                          // Countdown ring
                          SizedBox(
                            width: 260,
                            height: 260,
                            child: AnimatedBuilder(
                              animation: _animCtrl,
                              builder: (_, __) => CircularProgressIndicator(
                                value: 1.0 - _animCtrl.value,
                                strokeWidth: 5,
                                backgroundColor: AppTheme.hairline,
                                color: _countdown <= 3 ? AppTheme.danger : AppTheme.primary,
                              ),
                            ),
                          ),
                          // QR Code
                          if (_qrData != null)
                            ClipRRect(
                              borderRadius: BorderRadius.circular(12),
                              child: QrImageView(
                                data: _qrData!,
                                version: QrVersions.auto,
                                size: 230,
                                backgroundColor: Colors.white,
                                eyeStyle: const QrEyeStyle(eyeShape: QrEyeShape.square, color: AppTheme.primaryBlue),
                                dataModuleStyle: const QrDataModuleStyle(dataModuleShape: QrDataModuleShape.square, color: AppTheme.slateText),
                              ),
                            )
                          else
                            const SizedBox(width: 230, height: 230, child: Center(child: CircularProgressIndicator())),
                        ],
                      ),

                      const SizedBox(height: 20),

                      // Countdown chip
                      AnimatedContainer(
                        duration: const Duration(milliseconds: 300),
                        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
                        decoration: BoxDecoration(
                          color: _countdown <= 3 ? AppTheme.dangerBg : AppTheme.primarySoft,
                          borderRadius: BorderRadius.circular(999),
                        ),
                        child: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Icon(
                              Icons.timer_outlined,
                              size: 16,
                              color: _countdown <= 3 ? AppTheme.danger : AppTheme.primary,
                            ),
                            const SizedBox(width: 6),
                            Text(
                              'Refreshes in $_countdown seconds',
                              style: TextStyle(
                                fontSize: 13,
                                fontWeight: FontWeight.w700,
                                color: _countdown <= 3 ? AppTheme.danger : AppTheme.primary,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),

                const SizedBox(height: 20),

                // Stats row
                Row(
                  children: [
                    _StatCard(icon: Icons.qr_code_scanner_rounded, label: 'Scanned In', value: '$_scanCount', color: AppTheme.success),
                    const SizedBox(width: 12),
                    _StatCard(icon: Icons.access_time_rounded, label: 'Refresh', value: '${widget.refreshSecs}s', color: AppTheme.primary),
                  ],
                ),

                const SizedBox(height: 28),

                // Close session button
                SizedBox(
                  width: double.infinity,
                  height: 52,
                  child: OutlinedButton.icon(
                    onPressed: _closing ? null : _closeSession,
                    icon: _closing
                        ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2))
                        : const Icon(Icons.stop_circle_outlined, color: AppTheme.danger),
                    label: Text(
                      _closing ? 'Closing...' : 'Close Session',
                      style: const TextStyle(color: AppTheme.danger, fontWeight: FontWeight.w700),
                    ),
                    style: OutlinedButton.styleFrom(
                      side: const BorderSide(color: AppTheme.danger),
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      ],
    );
  }
}

class _StatCard extends StatelessWidget {
  final IconData icon;
  final String label;
  final String value;
  final Color color;

  const _StatCard({required this.icon, required this.label, required this.value, required this.color});

  @override
  Widget build(BuildContext context) {
    return Expanded(
      child: Container(
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(14),
          border: Border.all(color: AppTheme.hairline),
        ),
        child: Row(
          children: [
            Container(
              padding: const EdgeInsets.all(8),
              decoration: BoxDecoration(
                color: color.withValues(alpha: 0.1),
                borderRadius: BorderRadius.circular(8),
              ),
              child: Icon(icon, color: color, size: 18),
            ),
            const SizedBox(width: 12),
            Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(value, style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800, color: color)),
                Text(label, style: const TextStyle(fontSize: 11, color: AppTheme.slateMuted, fontWeight: FontWeight.w600)),
              ],
            ),
          ],
        ),
      ),
    );
  }
}
