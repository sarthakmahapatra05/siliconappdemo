import 'package:flutter/material.dart';
import 'package:qr_flutter/qr_flutter.dart';
import 'dart:convert';
import 'package:http/http.dart' as http;
import 'package:provider/provider.dart';
import 'package:app/features/auth/providers/auth_provider.dart';
import 'dart:async';
import 'package:app/core/api_config.dart';

class AttendXGenerator extends StatefulWidget {
  final String sessionId;
  const AttendXGenerator({Key? key, required this.sessionId}) : super(key: key);

  @override
  _AttendXGeneratorState createState() => _AttendXGeneratorState();
}

class _AttendXGeneratorState extends State<AttendXGenerator> {
  String? currentQrData;
  Timer? refreshTimer;
  bool isLoading = true;

  @override
  void initState() {
    super.initState();
    generateQr();
    refreshTimer = Timer.periodic(const Duration(seconds: 5), (timer) {
      generateQr();
    });
  }

  @override
  void dispose() {
    refreshTimer?.cancel();
    super.dispose();
  }

  Future<void> generateQr() async {
    final token = await Provider.of<AuthProvider>(context, listen: false).user?.id; // Using ID just as a dummy token for now
    try {
      final response = await http.get(
        Uri.parse('${ApiConfig.baseUrl}/api/attendx/generate/${widget.sessionId}'),
        headers: {'Authorization': 'Bearer placeholder_token'} // Use real token here
      );
      if (response.statusCode == 200) {
        setState(() {
          currentQrData = response.body; // Contains JSON with sessionId, timestamp, nonce, hmac
          isLoading = false;
        });
      }
    } catch (e) {
      // Handle error silently during refresh
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Live Attendance')),
      body: Center(
        child: isLoading
            ? const CircularProgressIndicator()
            : currentQrData == null
                ? const Text('Failed to load QR')
                : Column(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      QrImageView(
                        data: currentQrData!,
                        version: QrVersions.auto,
                        size: 300.0,
                        backgroundColor: Colors.white,
                      ),
                      const SizedBox(height: 20),
                      const Text(
                        'QR refreshes automatically to prevent screenshotting.',
                        style: TextStyle(color: Colors.grey),
                      )
                    ],
                  ),
      ),
    );
  }
}
