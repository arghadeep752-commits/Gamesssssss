/// NARO's policies in plain language. Review them with a lawyer before
/// publishing the app.
library;

const legalUpdated = '6 December 2026';

class LegalSection {
  const LegalSection(this.heading, this.paragraphs);

  final String heading;
  final List<String> paragraphs;
}

enum LegalDoc {
  terms('terms', 'Terms of Service', _terms),
  privacy('privacy', 'Privacy Policy', _privacy),
  guidelines('guidelines', 'Community Guidelines', _guidelines);

  const LegalDoc(this.slug, this.title, this.sections);

  final String slug;
  final String title;
  final List<LegalSection> sections;

  static LegalDoc fromSlug(String? slug) =>
      LegalDoc.values.firstWhere((doc) => doc.slug == slug, orElse: () => LegalDoc.terms);
}

const _terms = [
  LegalSection('Who can use NARO', [
    'You need to be at least 13 to have an account, and old enough in your country to agree to these terms. Each account is for one person.',
  ]),
  LegalSection('Your account', [
    'Give accurate details when you sign up and keep your password to yourself. You are responsible for what happens on your account.',
  ]),
  LegalSection('What you post', [
    'You own the photos, stories, Nano videos and messages you share. You let NARO store, show and send them to the people you choose, only to run the app.',
    'You can delete your posts at any time. Copies may stay in backups for a short while before they are removed.',
  ]),
  LegalSection('What is not allowed', [
    'Anything that breaks the law or the Community Guidelines, including harassment, hate, spam, impersonation and posting other people\'s work as your own.',
  ]),
  LegalSection('When we step in', [
    'We may remove content or limit, suspend or close accounts that break these terms. Where we can, we tell you why and how to appeal.',
  ]),
  LegalSection('Changes', [
    'If these terms change in a way that matters, we tell you in the app before the change takes effect.',
  ]),
  LegalSection('Leaving', [
    'You can delete your account whenever you like. Deleting it removes your profile and posts.',
  ]),
];

const _privacy = [
  LegalSection('What we collect', [
    'Your email, name, username, date of birth and password (stored only as a secure hash), what you post, and the basic device and usage details needed to keep the app running and safe.',
  ]),
  LegalSection('Why we use it', [
    'To run your account, show your posts to the people you choose, keep NARO safe from abuse and spam, and apply settings that suit your age.',
  ]),
  LegalSection('Your date of birth', [
    'It is never shown on your profile. Accounts of people under 18 start as private.',
  ]),
  LegalSection('Who sees what', [
    'Anyone signed in can see a public account\'s posts. A private account\'s posts are visible only to followers you approve. Your email is never shown to other people.',
  ]),
  LegalSection('Sharing', [
    'We do not sell your personal information. We use a small number of service providers, such as our database and hosting provider, to run NARO, and they may only use your data for that.',
  ]),
  LegalSection('Keeping it safe', [
    'Data travels encrypted. On your phone, your login session is kept in the device\'s secure storage.',
  ]),
  LegalSection('Your choices', [
    'You can edit your profile, make your account private and delete your account. Deleting your account removes your personal information except where we must keep some by law.',
  ]),
];

const _guidelines = [
  LegalSection('Share what is yours', [
    'Post photos and videos you made or have the right to share.',
  ]),
  LegalSection('Respect people', [
    'No harassment, bullying, threats or hate based on who someone is.',
  ]),
  LegalSection('Keep it safe', [
    'No content that encourages violence, self-harm or dangerous acts. No nudity or sexual content.',
  ]),
  LegalSection('Be real', [
    'Don\'t pretend to be someone else, buy followers or post spam.',
  ]),
  LegalSection('Respect privacy', [
    'Don\'t share other people\'s private information or photos of them without their permission.',
  ]),
  LegalSection('Report problems', [
    'Use Report on any post, Nano, comment or account. Reports are private, and we review every one.',
  ]),
];
