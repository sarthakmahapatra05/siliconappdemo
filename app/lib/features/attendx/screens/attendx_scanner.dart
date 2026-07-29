import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;
import 'package:app/core/api_config.dart';

class AttendXScanner extends StatefulWidget {
  const AttendXScanner({Key? key}) : super(key: key);

  @override
  _AttendXScannerState createState() => _AttendXScannerState();
}

class _AttendXScannerState extends State<AttendXScanner> {
  final _qrInputController = TextEditingController();
  bool isScanning = false;
  String statusMessage = '';

  Future<void> simulateScan() async {
    setState(() {
      isScanning = true;
      statusMessage = 'Verifying...';
    });

    try {
      final response = await http.post(
        Uri.parse('${ApiConfig.baseUrl}/api/attendx/scan'),
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer placeholder_token' // Replace with real JWT
        },
        body: _qrInputController.text, // Expecting the raw JSON payload from the QR
      );

      if (response.statusCode == 200) {
        setState(() => statusMessage = '✅ Check-in successful!');
      } else {
        setState(() => statusMessage = '❌ Error: ${response.body}');
      }
    } catch (e) {
      setState(() => statusMessage = 'Network Error');
    } finally {
      setState(() => isScanning = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Scan Attendance')),
      body: Padding(
        padding: const EdgeInsets.all(24.0),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            const Icon(Icons.qr_code_scanner, size: 100, color: Colors.grey),
            const SizedBox(height: 24),
            const Text('Camera viewfinder placeholder'),
            const SizedBox(height: 48),
            // Simulator for testing without real camera
            TextField(
              controller: _qrInputController,
              decoration: const InputDecoration(labelText: 'Paste QR JSON to simulate scan'),
              maxLines: 3,
            ),
            const SizedBox(height: 16),
            ElevatedButton(
              onPressed: isScanning ? null : simulateScan,
              child: isScanning ? const CircularProgressIndicator(color: Colors.white) : const Text('Simulate Scan'),
            ),
            const SizedBox(height: 24),
            Text(statusMessage, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
          ],
        ),
      ),
    );
  }
}
