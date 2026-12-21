import 'package:material_ui/material_ui.dart';
import 'package:url_launcher/url_launcher.dart';

import '../app_controller.dart';
import '../config/app_config.dart';
import '../l10n/strings.dart';

/// Thông tin ứng dụng: phiên bản, chế độ thiết bị, các trang pháp lý, mã nguồn và giấy phép.
/// (AGPL-3.0 yêu cầu người dùng thấy giấy phép và lấy được mã nguồn.)
class AboutScreen extends StatelessWidget {
  const AboutScreen({super.key, required this.app});

  final AppController app;

  static Future<void> _open(String url) =>
      launchUrl(Uri.parse(url), mode: LaunchMode.externalApplication);

  @override
  Widget build(BuildContext context) {
    final s = S.current;
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final dark = theme.brightness == Brightness.dark;
    final border = BorderSide(color: dark ? const Color(0xFF28392F) : const Color(0xFFE1EAE3));

    return Scaffold(
      appBar: AppBar(title: Text(s.about)),
      body: SafeArea(
        child: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 680),
            child: ListView(
              padding: const EdgeInsets.all(16),
              children: [
                Card(
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20), side: border),
                  child: Padding(
                    padding: const EdgeInsets.all(18),
                    child: Column(
                      children: [
                        Row(
                          children: [
                            Container(
                              width: 52,
                              height: 52,
                              decoration: BoxDecoration(
                                gradient: const LinearGradient(colors: [Color(0xFF135D28), Color(0xFF1E8E43)]),
                                borderRadius: BorderRadius.circular(15),
                              ),
                              child: const Icon(Icons.description_rounded, color: Colors.white, size: 28),
                            ),
                            const SizedBox(width: 14),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(s.appName, style: theme.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700)),
                                  const SizedBox(height: 2),
                                  Text(s.version(app.version), style: TextStyle(color: scheme.primary, fontWeight: FontWeight.w600, fontSize: 13)),
                                  Text('© ${DateTime.now().year} ${AppConfig.company}', style: theme.textTheme.bodySmall),
                                ],
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 14),
                        Container(
                          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                          decoration: BoxDecoration(
                            color: scheme.primary.withValues(alpha: 0.08),
                            borderRadius: BorderRadius.circular(12),
                          ),
                          child: Row(
                            children: [
                              Icon(app.device.isTablet ? Icons.tablet_mac_rounded : Icons.smartphone_rounded, color: scheme.primary, size: 20),
                              const SizedBox(width: 10),
                              Expanded(
                                child: Text(
                                  '${s.deviceMode}: ${app.device.isTablet ? s.tabletFull : s.phoneBasic}',
                                  style: theme.textTheme.bodyMedium?.copyWith(fontWeight: FontWeight.w500),
                                ),
                              ),
                            ],
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
                const SizedBox(height: 12),
                Card(
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16), side: border),
                  child: Column(
                    children: [
                      ListTile(leading: const Icon(Icons.privacy_tip_outlined), title: Text(s.privacy), trailing: const Icon(Icons.open_in_new_rounded, size: 18), onTap: () => _open(AppConfig.privacyUrl)),
                      const Divider(height: 1),
                      ListTile(leading: const Icon(Icons.gavel_outlined), title: Text(s.terms), trailing: const Icon(Icons.open_in_new_rounded, size: 18), onTap: () => _open(AppConfig.termsUrl)),
                      const Divider(height: 1),
                      ListTile(
                        leading: const Icon(Icons.support_agent),
                        title: Text(s.support),
                        subtitle: const Text(AppConfig.supportEmail),
                        trailing: const Icon(Icons.open_in_new_rounded, size: 18),
                        onTap: () => _open(AppConfig.supportUrl),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 12),
                Card(
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16), side: border),
                  child: Column(
                    children: [
                      ListTile(leading: const Icon(Icons.code), title: Text(s.sourceCode), trailing: const Icon(Icons.open_in_new_rounded, size: 18), onTap: () => _open(AppConfig.sourceUrl)),
                      const Divider(height: 1),
                      ListTile(
                        leading: const Icon(Icons.article_outlined),
                        title: Text(s.licenses),
                        trailing: const Icon(Icons.chevron_right_rounded),
                        onTap: () => showLicensePage(context: context, applicationName: s.appName, applicationVersion: app.version),
                      ),
                    ],
                  ),
                ),
                Padding(
                  padding: const EdgeInsets.fromLTRB(4, 14, 4, 8),
                  child: Text(s.licenseNote, style: theme.textTheme.bodySmall),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
