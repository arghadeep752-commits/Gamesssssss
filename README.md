# NARO

NARO is a social app for sharing photos, stories and Nano short videos with the people who follow you. It's built with Flutter, with Supabase as the backend.

GitHub Actions builds the Android APK from this branch and publishes it on the Releases page (`naro-v1.0.N`). Most phones need the `arm64-v8a` file.

## What's built

- A welcome screen, a five-step sign-up (email, name and username, password, date of birth, terms), login with email or username, email confirmation, and password reset
- Light, dark and system themes, saved on the device
- A signed-in account screen
- Supabase tables, rules and functions in `supabase/migrations/`

## Supabase setup

The app uses the `naro` project (`hvifbkcqytifhqupkhfr`, Mumbai). Two settings live only in the dashboard:

1. **Authentication > URL Configuration > Redirect URLs**: add `app.naro://auth-callback`. Links in confirmation and password-reset emails then open the app.
2. **Authentication > Emails > SMTP Settings**: Supabase's built-in mailer only delivers to your Supabase team's addresses, a few per hour. Add your own SMTP server (for example Resend, or Gmail with an app password) before other people sign up.

## How the backend protects people

- `profiles` is the public profile. The date of birth and terms acceptance live in `account_private`, readable only by the account owner, and never travel inside login tokens.
- Usernames follow one rule set on the phone and in the database: 3 to 30 lowercase letters, numbers, periods or underscores. Some names, like `naro` and `admin`, are reserved.
- People under 13 can't sign up. Accounts of people aged 13 to 17 start as private.
- Login by username never reveals anyone's email. Failed attempts are rate-limited per username and per network address.
- A sign-up that's never confirmed releases its username after 24 hours. Someone who fixes a mistyped email gets their username straight away.

## Design

The design follows the [unslop](https://github.com/heydamir/unslop) method by Damir Sokolovsky ([@heydamir](https://x.com/heydamir)), CC BY 4.0.

- **Character:** candid, graphic, calm
- **World:** black-and-white photography. Surfaces stay pure black and white, and photos carry the colour.
- **Moment:** one photograph on the welcome screen. The forms stay quiet.
- **Signature:** the 24-hour ring, an arc that shrinks as time runs out, like a story's timer. It's the app icon, it surrounds story avatars, and it counts down the wait before another email can be sent.
- **Type:** Instrument Sans for the interface. Instrument Serif appears only in the welcome headline.

The design tokens are in `lib/core/theme/`, and the shared components are in `lib/ui/`. `test/screenshots_test.dart` renders every screen in both themes on each build.

## Layout

```
lib/app/            router and app shell
lib/core/           config, theme tokens, secure session storage
lib/features/auth/  data (Supabase), domain rules, screens
lib/features/       account and legal screens
lib/ui/             buttons, fields, icons, the time ring
android_overlay/    manifest, icons and splash copied into the generated android/ folder
tool/ci/            build patching
tool/dev/           icon generator
supabase/           database migrations
```
