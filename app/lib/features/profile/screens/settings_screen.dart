import 'package:flutter/material.dart';
import 'package:app/core/theme.dart';

class SettingsScreen extends StatefulWidget {
  const SettingsScreen({super.key});

  @override
  State<SettingsScreen> createState() => _SettingsScreenState();
}

class _SettingsScreenState extends State<SettingsScreen> {
  String _theme = 'system';
  String _fontSize = 'medium';

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppTheme.slateBg,
      appBar: AppBar(
        backgroundColor: AppTheme.slateBg,
        foregroundColor: AppTheme.slateText,
        elevation: 0,
        centerTitle: true,
        title: const Text('Settings', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700)),
      ),
      body: ListView(
        children: [
          const Padding(
            padding: EdgeInsets.fromLTRB(18, 14, 18, 8),
            child: Text('APPEARANCE', style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w700, color: AppTheme.slateMuted, letterSpacing: 0.5)),
          ),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 18),
            child: Row(
              children: [
                _AppearanceCard(
                  icon: Icons.light_mode_outlined,
                  label: 'Light',
                  isSelected: _theme == 'light',
                  onTap: () => setState(() => _theme = 'light'),
                ),
                const SizedBox(width: 10),
                _AppearanceCard(
                  icon: Icons.dark_mode_outlined,
                  label: 'Dark',
                  isSelected: _theme == 'dark',
                  onTap: () => setState(() => _theme = 'dark'),
                ),
                const SizedBox(width: 10),
                _AppearanceCard(
                  icon: Icons.phone_iphone,
                  label: 'System',
                  isSelected: _theme == 'system',
                  onTap: () => setState(() => _theme = 'system'),
                ),
              ],
            ),
          ),
          
          const Padding(
            padding: EdgeInsets.fromLTRB(18, 24, 18, 8),
            child: Text('FONT SIZE', style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w700, color: AppTheme.slateMuted, letterSpacing: 0.5)),
          ),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 18),
            child: Row(
              children: [
                _FontSizeBtn(label: 'Small', isSelected: _fontSize == 'small', onTap: () => setState(() => _fontSize = 'small')),
                const SizedBox(width: 8),
                _FontSizeBtn(label: 'Medium', isSelected: _fontSize == 'medium', onTap: () => setState(() => _fontSize = 'medium')),
                const SizedBox(width: 8),
                _FontSizeBtn(label: 'Large', isSelected: _fontSize == 'large', onTap: () => setState(() => _fontSize = 'large')),
              ],
            ),
          ),

          const Padding(
            padding: EdgeInsets.fromLTRB(18, 24, 18, 8),
            child: Text('PREFERENCES', style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w700, color: AppTheme.slateMuted, letterSpacing: 0.5)),
          ),
          _SettingsRow(icon: Icons.notifications_none, label: 'Push Notifications', value: 'On'),
          _SettingsRow(icon: Icons.language, label: 'Language', value: 'English (US)'),
          
          const Padding(
            padding: EdgeInsets.fromLTRB(18, 24, 18, 8),
            child: Text('SUPPORT', style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w700, color: AppTheme.slateMuted, letterSpacing: 0.5)),
          ),
          _SettingsRow(icon: Icons.help_outline, label: 'Help Center'),
          _SettingsRow(icon: Icons.privacy_tip_outlined, label: 'Privacy Policy'),
          _SettingsRow(icon: Icons.info_outline, label: 'About', value: 'v4.13.0'),
        ],
      ),
    );
  }
}

class _AppearanceCard extends StatelessWidget {
  final IconData icon;
  final String label;
  final bool isSelected;
  final VoidCallback onTap;

  const _AppearanceCard({required this.icon, required this.label, required this.isSelected, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return Expanded(
      child: GestureDetector(
        onTap: onTap,
        child: Container(
          padding: const EdgeInsets.symmetric(vertical: 16, horizontal: 10),
          decoration: BoxDecoration(
            color: isSelected ? AppTheme.primarySoft : Colors.transparent,
            border: Border.all(color: isSelected ? AppTheme.primary : AppTheme.hairline, width: 1.5),
            borderRadius: BorderRadius.circular(12),
          ),
          child: Column(
            children: [
              Icon(icon, size: 21, color: isSelected ? AppTheme.primary : AppTheme.slateMuted),
              const SizedBox(height: 8),
              Text(label, style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: isSelected ? AppTheme.primary : AppTheme.slateBody)),
            ],
          ),
        ),
      ),
    );
  }
}

class _FontSizeBtn extends StatelessWidget {
  final String label;
  final bool isSelected;
  final VoidCallback onTap;

  const _FontSizeBtn({required this.label, required this.isSelected, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return Expanded(
      child: GestureDetector(
        onTap: onTap,
        child: Container(
          padding: const EdgeInsets.symmetric(vertical: 9),
          alignment: Alignment.center,
          decoration: BoxDecoration(
            color: isSelected ? AppTheme.primarySoft : Colors.transparent,
            border: Border.all(color: isSelected ? AppTheme.primary : AppTheme.hairline, width: 1.5),
            borderRadius: BorderRadius.circular(10),
          ),
          child: Text(label, style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w600, color: isSelected ? AppTheme.primary : AppTheme.slateBody)),
        ),
      ),
    );
  }
}

class _SettingsRow extends StatelessWidget {
  final IconData icon;
  final String label;
  final String? value;

  const _SettingsRow({required this.icon, required this.label, this.value});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(vertical: 13, horizontal: 18),
      decoration: const BoxDecoration(
        border: Border(bottom: BorderSide(color: AppTheme.hairline)),
      ),
      child: Row(
        children: [
          Icon(icon, size: 18, color: AppTheme.slateMuted),
          const SizedBox(width: 12),
          Expanded(child: Text(label, style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: AppTheme.slateBody))),
          if (value != null) ...[
            Text(value!, style: const TextStyle(fontSize: 12.5, color: AppTheme.slateMuted)),
            const SizedBox(width: 2),
          ],
          const Icon(Icons.chevron_right, size: 18, color: AppTheme.slateMuted),
        ],
      ),
    );
  }
}
