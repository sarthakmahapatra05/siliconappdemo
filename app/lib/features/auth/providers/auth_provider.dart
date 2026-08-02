import 'package:flutter/material.dart';
import 'package:app/features/auth/services/auth_service.dart';
import 'package:app/core/models/user.dart';

class AuthProvider with ChangeNotifier {
  User? _user;
  bool _isLoading = false;
  final AuthService _authService = AuthService();

  User? get user => _user;
  bool get isLoading => _isLoading;
  bool get isAuthenticated => _user != null;

  Future<String?> getToken() async {
    return await _authService.getToken();
  }

  Future<bool> login(String username, String password, bool rememberMe) async {
    _isLoading = true;
    notifyListeners();

    final result = await _authService.login(username, password, rememberMe);
    
    if (result['success']) {
      _user = result['user'];
      _isLoading = false;
      notifyListeners();
      return true;
    } else {
      _isLoading = false;
      notifyListeners();
      return false;
    }
  }

  Future<void> loginAsGuest() async {
    _isLoading = true;
    notifyListeners();
    
    // Simulate network delay for UX
    await Future.delayed(const Duration(milliseconds: 600));
    
    _user = User(id: 'guest', username: 'Guest', role: 'guest');
    
    _isLoading = false;
    notifyListeners();
  }

  Future<void> logout() async {
    await _authService.logout();
    _user = null;
    notifyListeners();
  }

  /// Called from SplashScreen: try to restore a persisted session
  Future<bool> tryRestoreSession() async {
    final result = await _authService.tryRestoreSession();
    if (result != null) {
      _user = result['user'];
      notifyListeners();
      return true;
    }
    return false;
  }
}
