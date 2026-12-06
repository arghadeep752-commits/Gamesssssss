/// Build-time settings. The publishable key is meant to ship inside the app:
/// row-level security on the database decides what it can reach.
abstract final class Env {
  static const supabaseUrl = String.fromEnvironment(
    'SUPABASE_URL',
    defaultValue: 'https://hvifbkcqytifhqupkhfr.supabase.co',
  );

  static const supabasePublishableKey = String.fromEnvironment(
    'SUPABASE_PUBLISHABLE_KEY',
    defaultValue: 'sb_publishable_7H8KYfr_win8NOdQzpaf1w_p_6oOCaI',
  );

  /// Where links in confirmation and password emails return to. It has to be
  /// listed under Authentication > URL Configuration > Redirect URLs in Supabase.
  static const authRedirectUrl = 'app.naro://auth-callback';

  /// Bumped whenever the Terms of Service change, so acceptance can be tracked.
  static const termsVersion = '2026-12';
}
