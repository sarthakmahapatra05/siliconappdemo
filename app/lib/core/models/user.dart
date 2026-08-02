class User {
  final String id;
  final String username;
  final String role;
  final String? displayName;
  final String? email;

  // uid is an alias for id for convenience
  String get uid => id;

  User({required this.id, required this.username, required this.role, this.displayName, this.email});

  factory User.fromJson(Map<String, dynamic> json) {
    return User(
      id: json['id'] ?? json['uid'] ?? '',
      username: json['username'] ?? '',
      role: json['role'] ?? 'guest',
      displayName: json['display_name'] ?? json['displayName'],
      email: json['email'],
    );
  }
}
