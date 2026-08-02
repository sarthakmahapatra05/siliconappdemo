import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';
import 'package:app/core/api_config.dart';
import 'package:app/core/theme.dart';
import 'package:flutter/services.dart';
import 'package:mobile_scanner/mobile_scanner.dart';
import 'dart:ui';
import 'package:app/features/attendx/screens/attendance_marked_screen.dart';

class AttendXScanner extends StatefulWidget {
  const AttendXScanner({super.key});

  @override
  State<AttendXScanner> createState() => _AttendXScannerState();
}

class _AttendXScannerState extends State<AttendXScanner> {
  final MobileScannerController _scannerController = MobileScannerController();
  bool _isProcessing = false;

  @override
  void dispose() {
    _scannerController.dispose();
    super.dispose();
  }

  void _onDetect(BarcodeCapture capture) async {
    if (_isProcessing) return;

    final List<Barcode> barcodes = capture.barcodes;
    if (barcodes.isNotEmpty && barcodes.first.rawValue != null) {
      final String rawValue = barcodes.first.rawValue!;
      
      try {
        final payload = jsonDecode(rawValue);
        if (payload['sessionId'] != null && payload['hmac'] != null) {
          HapticFeedback.mediumImpact(); // Premium haptic feedback
          setState(() {
            _isProcessing = true;
          });
          _scannerController.stop();
          
          _showFeedbackAndSubmit(payload);
        }
      } catch (e) {
        // Invalid QR format
      }
    }
  }

  Future<void> _showFeedbackAndSubmit(Map<String, dynamic> payload) async {
    int rating = 5;
    final commentController = TextEditingController();

    final bool? shouldSubmit = await showDialog<bool>(
      context: context,
      barrierDismissible: false,
      builder: (context) {
        return StatefulBuilder(
          builder: (context, setStateDialog) {
            return AlertDialog(
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
              title: const Text('Session Feedback', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w700)),
              content: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  const Text('How was the session?', style: TextStyle(fontSize: 14)),
                  const SizedBox(height: 16),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: List.generate(5, (index) {
                      return IconButton(
                        icon: Icon(
                          index < rating ? Icons.star : Icons.star_border,
                          color: Colors.amber,
                          size: 32,
                        ),
                        onPressed: () {
                          setStateDialog(() {
                            rating = index + 1;
                          });
                        },
                      );
                    }),
                  ),
                  const SizedBox(height: 16),
                  TextField(
                    controller: commentController,
                    decoration: InputDecoration(
                      hintText: 'Any comments? (Optional)',
                      border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
                    ),
                    maxLines: 2,
                  )
                ],
              ),
              actions: [
                TextButton(
                  onPressed: () => Navigator.of(context).pop(false),
                  child: const Text('Cancel', style: TextStyle(color: AppTheme.slateMuted)),
                ),
                ElevatedButton(
                  onPressed: () => Navigator.of(context).pop(true),
                  child: const Text('Submit & Mark'),
                ),
              ],
            );
          }
        );
      },
    );

    if (shouldSubmit == true) {
      await _submitAttendance(payload, rating, commentController.text);
    } else {
      setState(() {
        _isProcessing = false;
      });
      _scannerController.start();
    }
  }

  Future<void> _submitAttendance(Map<String, dynamic> payload, int rating, String comment) async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final token = prefs.getString('token') ?? '';

      payload['deviceHash'] = 'mobile_app_device'; // Typically generated uniquely
      payload['feedback_rating'] = rating;
      payload['feedback_comment'] = comment;

      final response = await http.post(
        Uri.parse('${ApiConfig.baseUrl}/api/attendx/scan'),
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer $token',
        },
        body: jsonEncode(payload),
      );

      final data = jsonDecode(response.body);

      if (response.statusCode == 200) {
        if (mounted) {
          Navigator.of(context).pushReplacement(
            MaterialPageRoute(
              builder: (_) => AttendanceMarkedScreen(
                sessionName: 'AttendX Session', // Should get from backend ideally
                timeMarked: TimeOfDay.now().format(context),
                location: 'Campus',
              ),
            ),
          );
        }
      } else {
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(data['error'] ?? 'Check-in failed')));
          setState(() { _isProcessing = false; });
          _scannerController.start();
        }
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Network error. Please try again.')));
        setState(() { _isProcessing = false; });
        _scannerController.start();
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Colors.black,
      extendBodyBehindAppBar: true,
      appBar: AppBar(
        title: const Text('Scan QR Code', style: TextStyle(fontWeight: FontWeight.w600, letterSpacing: 0.5)),
        backgroundColor: Colors.transparent,
        foregroundColor: Colors.white,
        elevation: 0,
        centerTitle: true,
        iconTheme: const IconThemeData(color: Colors.white),
      ),
      body: Stack(
        children: [
          MobileScanner(
            controller: _scannerController,
            onDetect: _onDetect,
          ),
          
          // Premium Glassmorphism Scanner Overlay
          Positioned.fill(
            child: PremiumScannerOverlay(
              borderColor: AppTheme.primary,
              cutOutSize: MediaQuery.of(context).size.width * 0.75,
            ),
          ),
          
          // Floating Instruction Panel
          Positioned(
            bottom: 80,
            left: 32,
            right: 32,
            child: ClipRRect(
              borderRadius: BorderRadius.circular(24),
              child: BackdropFilter(
                filter: ImageFilter.blur(sigmaX: 10, sigmaY: 10),
                child: Container(
                  padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 16),
                  decoration: BoxDecoration(
                    color: Colors.white.withOpacity(0.15),
                    borderRadius: BorderRadius.circular(24),
                    border: Border.all(color: Colors.white.withOpacity(0.2), width: 1.5),
                  ),
                  child: Row(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      if (_isProcessing) 
                        const Padding(
                          padding: EdgeInsets.only(right: 16),
                          child: SizedBox(
                            width: 20, height: 20, 
                            child: CircularProgressIndicator(strokeWidth: 2.5, color: Colors.white)
                          ),
                        )
                      else
                        const Padding(
                          padding: EdgeInsets.only(right: 12),
                          child: Icon(Icons.qr_code_scanner_rounded, color: Colors.white, size: 22),
                        ),
                      Text(
                        _isProcessing ? 'Processing QR...' : 'Align QR within the frame',
                        style: const TextStyle(
                          color: Colors.white, 
                          fontSize: 16, 
                          fontWeight: FontWeight.w600,
                          letterSpacing: 0.3,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          )
        ],
      ),
    );
  }
}

class PremiumScannerOverlay extends StatefulWidget {
  final Color borderColor;
  final double cutOutSize;

  const PremiumScannerOverlay({
    Key? key,
    required this.borderColor,
    required this.cutOutSize,
  }) : super(key: key);

  @override
  State<PremiumScannerOverlay> createState() => _PremiumScannerOverlayState();
}

class _PremiumScannerOverlayState extends State<PremiumScannerOverlay> with SingleTickerProviderStateMixin {
  late AnimationController _animationController;

  @override
  void initState() {
    super.initState();
    _animationController = AnimationController(
      vsync: this,
      duration: const Duration(seconds: 3),
    )..repeat(reverse: true);
  }

  @override
  void dispose() {
    _animationController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: _animationController,
      builder: (context, child) {
        return Stack(
          children: [
            // Frosted glass background with cutout
            ClipPath(
              clipper: _ScannerClipper(widget.cutOutSize),
              child: BackdropFilter(
                filter: ImageFilter.blur(sigmaX: 8, sigmaY: 8),
                child: Container(
                  color: Colors.black.withOpacity(0.4),
                ),
              ),
            ),
            
            // Reticle / Corners
            CustomPaint(
              painter: _ReticlePainter(
                borderColor: widget.borderColor,
                cutOutSize: widget.cutOutSize,
                animationValue: _animationController.value,
              ),
              child: Container(),
            ),
          ],
        );
      },
    );
  }
}

class _ScannerClipper extends CustomClipper<Path> {
  final double cutOutSize;
  _ScannerClipper(this.cutOutSize);

  @override
  Path getClip(Size size) {
    final path = Path()..addRect(Rect.fromLTWH(0, 0, size.width, size.height));
    final cutOutRect = Rect.fromCenter(
      center: Offset(size.width / 2, size.height / 2),
      width: cutOutSize,
      height: cutOutSize,
    );
    final cutOutPath = Path()..addRRect(RRect.fromRectAndRadius(cutOutRect, const Radius.circular(32)));
    return Path.combine(PathOperation.difference, path, cutOutPath);
  }

  @override
  bool shouldReclip(covariant CustomClipper<Path> oldClipper) => true;
}

class _ReticlePainter extends CustomPainter {
  final Color borderColor;
  final double cutOutSize;
  final double animationValue;

  _ReticlePainter({
    required this.borderColor,
    required this.cutOutSize,
    required this.animationValue,
  });

  @override
  void paint(Canvas canvas, Size size) {
    final cutOutRect = Rect.fromCenter(
      center: Offset(size.width / 2, size.height / 2),
      width: cutOutSize,
      height: cutOutSize,
    );
    
    final r = 32.0; // border radius
    final borderLength = 50.0;
    
    // Draw glowing corners
    final cornerPaint = Paint()
      ..color = Colors.white
      ..style = PaintingStyle.stroke
      ..strokeWidth = 4.0
      ..strokeCap = StrokeCap.round;

    final double left = cutOutRect.left;
    final double top = cutOutRect.top;
    final double right = cutOutRect.right;
    final double bottom = cutOutRect.bottom;

    // TL
    canvas.drawPath(Path()..moveTo(left, top + r + borderLength)..lineTo(left, top + r)..arcToPoint(Offset(left + r, top), radius: Radius.circular(r))..lineTo(left + r + borderLength, top), cornerPaint);
    // TR
    canvas.drawPath(Path()..moveTo(right - r - borderLength, top)..lineTo(right - r, top)..arcToPoint(Offset(right, top + r), radius: Radius.circular(r))..lineTo(right, top + r + borderLength), cornerPaint);
    // BL
    canvas.drawPath(Path()..moveTo(left, bottom - r - borderLength)..lineTo(left, bottom - r)..arcToPoint(Offset(left + r, bottom), radius: Radius.circular(r), clockwise: false)..lineTo(left + r + borderLength, bottom), cornerPaint);
    // BR
    canvas.drawPath(Path()..moveTo(right - r - borderLength, bottom)..lineTo(right - r, bottom)..arcToPoint(Offset(right, bottom - r), radius: Radius.circular(r), clockwise: false)..lineTo(right, bottom - r - borderLength), cornerPaint);

    // Smooth sweeping scanner line
    final scanLineY = top + r + ((cutOutSize - 2 * r) * animationValue);
    
    final scanGlow = Paint()
      ..color = borderColor.withOpacity(0.8)
      ..style = PaintingStyle.stroke
      ..strokeWidth = 3.0
      ..strokeCap = StrokeCap.round
      ..maskFilter = const MaskFilter.blur(BlurStyle.normal, 8);
      
    final scanCore = Paint()
      ..color = Colors.white
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2.0
      ..strokeCap = StrokeCap.round;

    final paddingX = 16.0;
    canvas.drawLine(Offset(left + paddingX, scanLineY), Offset(right - paddingX, scanLineY), scanGlow);
    canvas.drawLine(Offset(left + paddingX, scanLineY), Offset(right - paddingX, scanLineY), scanCore);
  }

  @override
  bool shouldRepaint(covariant _ReticlePainter oldDelegate) => true;
}
