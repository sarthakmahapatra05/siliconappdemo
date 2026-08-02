import 'dart:convert';
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';
import 'package:app/core/models/user.dart';
import 'package:app/core/api_config.dart';

class AuthService {
  // Session-only token (not persisted)
  static String? _sessionToken;

  static String get baseUrl => '${ApiConfig.baseUrl}/api/auth';

  Future<Map<String, dynamic>> login(String username, String password, bool rememberMe) async {
    final response = await http.post(
      Uri.parse('$baseUrl/login'),
      headers: {'Content-Type': 'application/json'},
      body: jsonEncode({'username': username, 'password': password}),
    );

    if (response.statusCode == 200) {
      final data = jsonDecode(response.body);
      final token = data['token'] ?? '';
      
      if (rememberMe) {
        // Persisted: survives app restarts
        final prefs = await SharedPreferences.getInstance();
        await prefs.setString('token', token);
        await prefs.remove('session_token'); // Clear session-only
      } else {
        // Session-only
        _sessionToken = token;
        // Also store for other screens that read from prefs
        final prefs = await SharedPreferences.getInstance();
        await prefs.setString('token', token);
      }
      
      return {'success': true, 'user': User.fromJson(data['user'])};
    } else {
      final error = jsonDecode(response.body);
      return {'success': false, 'error': error['error'] ?? 'Login failed'};
    }
  }

  Future<void> logout() async {
    _sessionToken = null;
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove('token');
  }

  Future<String?> getToken() async {
    if (_sessionToken != null) return _sessionToken;
    final prefs = await SharedPreferences.getInstance();
    return prefs.getString('token');
  }

  /// Try to restore a persisted session
  Future<Map<String, dynamic>?> tryRestoreSession() async {
    final prefs = await SharedPreferences.getInstance();
    final token = prefs.getString('token');
    if (token == null) return null;

    try {
      final res = await http.get(
        Uri.parse('$baseUrl/profile'),
        headers: {'Authorization': 'Bearer $token'},
      );
      if (res.statusCode == 200) {
        final data = jsonDecode(res.body);
        return {'token': token, 'user': User.fromJson(data)};
      }
    } catch (_) {}
    
    // Token is invalid
    await prefs.remove('token');
    return null;
  }
}

