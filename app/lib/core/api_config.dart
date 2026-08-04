import 'package:flutter/foundation.dart'
    show kIsWeb, debugPrint, defaultTargetPlatform, TargetPlatform;

/// Resolves the API origin for every platform the app ships to.
///
/// Production/demo builds inject the origin at compile time:
///
///   flutter build web --release \
///     --dart-define=API_BASE_URL=https://silicon-api.onrender.com
///
/// `String.fromEnvironment` is const-evaluated, so the value is baked into the
/// bundle — changing it requires a rebuild, not just a redeploy.
///
/// Note: this file must not import `dart:io`. That library does not exist on
/// the web target and importing it fails `flutter build web` at compile time,
/// regardless of any `kIsWeb` guard (guards are runtime, the import is not).
class ApiConfig {
  static const String _configuredBaseUrl =
      String.fromEnvironment('API_BASE_URL');

  /// True when the injected value is an absolute origin. A value without a
  /// scheme is treated by the browser as a *relative* path, so requests
  /// silently go to the page's own domain instead of the API — which surfaces
  /// as a 405 from the host with nothing pointing at the real cause.
  static bool get _isUsable =>
      _configuredBaseUrl.startsWith('http://') ||
      _configuredBaseUrl.startsWith('https://');

  /// Origin only, no trailing slash — e.g. `https://silicon-api.onrender.com`.
  static String get baseUrl {
    if (_isUsable) {
      return _configuredBaseUrl.replaceAll(RegExp(r'/+$'), '');
    }

    if (_configuredBaseUrl.isNotEmpty) {
      debugPrint(
        '[config] API_BASE_URL is "$_configuredBaseUrl", which is not an '
        'absolute URL. It must start with https:// — e.g. '
        'https://silicon-api.onrender.com. Falling back to localhost.',
      );
    }

    // Local development fallbacks, unchanged from the original behaviour.
    if (!kIsWeb && defaultTargetPlatform == TargetPlatform.android) {
      return 'http://10.0.2.2:3000'; // Android emulator's host loopback alias
    }
    return 'http://127.0.0.1:3000';
  }

  /// WebSocket origin derived from [baseUrl]: https becomes wss, http becomes ws.
  /// A page served over HTTPS cannot open an insecure `ws://` socket, so these
  /// must stay in step.
  static String get wsBaseUrl {
    final url = baseUrl;
    if (url.startsWith('https://')) return 'wss://${url.substring(8)}';
    if (url.startsWith('http://')) return 'ws://${url.substring(7)}';
    return url;
  }

  /// True when the app is falling back to localhost — either no origin was
  /// injected, or the injected value was not an absolute URL. Useful for
  /// showing a "not configured" state instead of failing silently.
  static bool get isUsingLocalFallback => !_isUsable;
}
