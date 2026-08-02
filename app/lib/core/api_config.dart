import 'dart:io' show Platform;
import 'package:flutter/foundation.dart' show kIsWeb;

class ApiConfig {
  static String get host {
    if (kIsWeb) {
      return '127.0.0.1';
    }
    try {
      if (Platform.isAndroid) {
        return '10.0.2.2';
      }
    } catch (_) {
      // Platform might throw if not available, though kIsWeb handles the web case
    }
    return '127.0.0.1';
  }

  static String get baseUrl => 'http://$host:3000';
  static String get wsBaseUrl => 'ws://$host:3000';
}
