import 'package:flutter/material.dart' show Icons, IconData;
import 'package:flutter/painting.dart';

enum Kind {
  game('Game', 'Games'),
  app('App', 'Apps'),
  film('Film', 'Film');

  const Kind(this.label, this.plural);
  final String label;
  final String plural;
}

/// Colours of one project's marble: a lit side, a body and a shadow side,
/// plus the two ends of the mark's gradient.
class MarbleColors {
  const MarbleColors({
    required this.light,
    required this.base,
    required this.deep,
    this.markTop = const Color(0xFFFFFFFF),
    this.markBottom = const Color(0xFFF1E6E0),
  });

  final Color light;
  final Color base;
  final Color deep;
  final Color markTop;
  final Color markBottom;
}

class Project {
  const Project({
    required this.id,
    required this.title,
    required this.kind,
    required this.summary,
    required this.details,
    required this.stack,
    required this.platform,
    required this.status,
    required this.highlights,
    required this.mark,
    required this.colors,
    this.branch,
    this.subtitle,
    this.weight = 1.0,
    this.year = 2026,
  });

  final String id;
  final String title;
  final Kind kind;

  /// One line for cards and the index.
  final String summary;

  /// A short paragraph for the project page.
  final String details;
  final List<String> stack;
  final String platform;
  final String status;
  final List<String> highlights;
  final IconData mark;
  final MarbleColors colors;

  /// Branch of the Gamesssssss repository the project lives on.
  final String? branch;
  final String? subtitle;

  /// Size of the project's marble, roughly 0.6 to 1.3.
  final double weight;
  final int year;
}

const projects = <Project>[
  Project(
    id: 'danga',
    title: 'Danga',
    kind: Kind.game,
    summary: 'An open-world game set in Agartala, Tripura',
    details: 'Danga is an open-world Indian action game inspired by the GTA series and set in Agartala, '
        'Tripura. You can drive cars and bikes, take a boat or a helicopter, visit the gun shop, change '
        'clothes, own a house and use an in-game phone with cheats. It started in Unity 6 and is being '
        'ported to Godot, with 3D models made in Hyper3D Rodin.',
    stack: ['Unity 6', 'Godot', 'Hyper3D Rodin'],
    platform: 'Android',
    status: 'APK on GitHub Releases',
    branch: 'danga',
    highlights: [
      'Cars, bikes, boats and a helicopter',
      'Gun shop, clothes and a house of your own',
      'In-game phone with cheats',
      'A compact map with an Indian look',
    ],
    mark: Icons.directions_car_rounded,
    colors: MarbleColors(light: Color(0xFFFFA36E), base: Color(0xFFD9572B), deep: Color(0xFF6E220C)),
    weight: 1.3,
  ),
  Project(
    id: 'moulika',
    title: 'Moulika',
    kind: Kind.game,
    summary: 'Three days to escape a haunted Indian school',
    details: 'Moulika is a Granny-style 3D horror game. You have three days to escape a creepy Indian '
        'school while Moulika, a chudail in a saree, hunts the corridors. Pry the planks off the main '
        'door with a hammer, find its key, and pick Easy, Normal or Hard. Built in Godot, with a Unity 6 '
        'version, Hindi voice-overs made with ElevenLabs and objects made in Hyper3D Rodin.',
    stack: ['Godot', 'Unity 6', 'ElevenLabs', 'Hyper3D Rodin'],
    platform: 'Android',
    status: 'Getting ready for Google Play',
    branch: 'ragini',
    subtitle: 'Formerly Ragini',
    highlights: [
      'Three days to escape the school',
      'Hammer, planks and the main door key',
      'Easy, Normal and Hard modes',
      'Cutscenes and Hindi voice-overs',
    ],
    mark: Icons.school_rounded,
    colors: MarbleColors(light: Color(0xFFE26A70), base: Color(0xFF8E1F2B), deep: Color(0xFF34060C)),
    weight: 1.3,
  ),
  Project(
    id: 'naro',
    title: 'NARO',
    kind: Kind.app,
    summary: 'A black-and-white social app for photos, stories and short videos',
    details: 'NARO is an Instagram-style social app with a black-and-white identity of its own. Stories '
        'sit inside a 24-hour ring, short videos live in a feed called Nano, and conversations happen in '
        'live chat. It is written in Flutter on a Supabase backend.',
    stack: ['Flutter', 'Supabase'],
    platform: 'Android',
    status: 'APK on GitHub Releases',
    branch: 'naro',
    highlights: [
      'Stories in a 24-hour ring, with a 3D cube between them',
      'Photo editor with black-and-white looks',
      'Live chat with typing and unsend',
      'Comment likes, mentions and Nano views',
    ],
    mark: Icons.data_usage_rounded,
    colors: MarbleColors(
      light: Color(0xFF8A8A90),
      base: Color(0xFF2E2E31),
      deep: Color(0xFF0B0B0C),
      markTop: Color(0xFFFFFFFF),
      markBottom: Color(0xFFD9D9DC),
    ),
    weight: 1.2,
  ),
  Project(
    id: 'gandiva',
    title: 'Gandiva',
    kind: Kind.game,
    summary: 'A chariot archery battle royale from the Mahabharata',
    details: "Gandiva is a third-person 3D battle royale inspired by the Mahabharata. Arjuna fights from a "
        "chariot driven by Krishna with the Gandiva bow, against eleven enemy warriors or up to nineteen. "
        "A safe zone closes in, pickups and a divine arrow turn the fight, and a match lasts five to eight "
        "minutes, with Krishna's guidance along the way.",
    stack: ['Godot 4', 'GDScript'],
    platform: 'Android, landscape',
    status: 'Offline single-player',
    highlights: [
      'Archery from a moving chariot',
      '11 to 19 warriors and a shrinking safe zone',
      'Pickups and a divine arrow',
      'Cinematic opening and story cutscenes',
    ],
    mark: Icons.gps_fixed_rounded,
    colors: MarbleColors(light: Color(0xFFF7DC8A), base: Color(0xFFC59A2E), deep: Color(0xFF5E420A)),
    weight: 1.15,
  ),
  Project(
    id: 'hime',
    title: 'Hime',
    kind: Kind.app,
    summary: 'Messaging with voice and video calls',
    details: 'Hime is a messaging app with voice and video calls, written in Flutter on Supabase. You sign '
        'in with your phone number alone, and the one-time codes go out for free from an Android phone '
        'running an SMS gateway app.',
    stack: ['Flutter', 'Supabase'],
    platform: 'Android',
    status: 'Built in GitHub Actions',
    branch: 'hime',
    highlights: [
      'Sign in with a phone number, no email or password',
      'Free sign-in codes sent from a phone',
      'Voice and video calling',
      'Designed to run on free services only',
    ],
    mark: Icons.forum_rounded,
    colors: MarbleColors(light: Color(0xFFFAC0CB), base: Color(0xFFE27D93), deep: Color(0xFF8F3550)),
    weight: 1.05,
  ),
  Project(
    id: 'vishnu-ai',
    title: 'Vishnu AI',
    kind: Kind.app,
    summary: 'A chat assistant with three models: Ananta, Astra and Garuda',
    details: 'Vishnu AI is a ChatGPT-style chat website built in React. It offers three models: Ananta for '
        'flagship answers, Astra for reasoning and Garuda for speed, and each one answers with live web '
        'search. Sign-in uses Google through Supabase, and the site is hosted on GitHub Pages.',
    stack: ['React', 'Supabase'],
    platform: 'Web',
    status: 'Hosted on GitHub Pages',
    branch: 'gh-pages',
    highlights: [
      'Ananta 1.0, Astra 1.0 and Garuda 1.0',
      'Answers that use web search',
      'Google sign-in with no email confirmation step',
    ],
    mark: Icons.chat_bubble_rounded,
    colors: MarbleColors(
      light: Color(0xFF55504D),
      base: Color(0xFF221F1E),
      deep: Color(0xFF0A0909),
      markTop: Color(0xFFFFC069),
      markBottom: Color(0xFFE88A2A),
    ),
    weight: 1.0,
  ),
  Project(
    id: 'camero-plus',
    title: 'Camero Plus',
    kind: Kind.app,
    summary: 'A pro camera with cinematic photo and video editing',
    details: 'Camero Plus is a professional camera and editing app for Android, written in React Native '
        'and TypeScript with native camera code. On phones without the hardware it offers clearly '
        'labelled software versions: stabilization, a macro mode on every phone, and upscaled 4K with a '
        'smooth 60 fps export.',
    stack: ['React Native', 'TypeScript', 'Kotlin'],
    platform: 'Android',
    status: 'Built in GitHub Actions',
    branch: 'camero-plus',
    highlights: [
      '4K, 60 fps, RAW and OIS where the phone supports them',
      'Software stabilization and macro on every phone',
      'Upscaled 4K and Smooth 60 export, labelled as software',
      'Cinematic photo and video editing',
    ],
    mark: Icons.camera_rounded,
    colors: MarbleColors(light: Color(0xFF86A8E6), base: Color(0xFF2F4C8F), deep: Color(0xFF0E1834)),
    weight: 1.0,
  ),
  Project(
    id: 'chaya',
    title: 'Chaya',
    kind: Kind.game,
    summary: 'An Indian Granny-style horror game',
    details: 'Chaya is an Indian horror game in the Granny style, built in Godot for Android, with a '
        'release date of 16 November 2026.',
    stack: ['Godot'],
    platform: 'Android',
    status: 'Release date 16 Nov 2026',
    branch: 'chaya',
    highlights: [
      'Granny-style horror for Android',
      'Built in Godot',
      'Release date 16 November 2026',
    ],
    mark: Icons.dark_mode_rounded,
    colors: MarbleColors(light: Color(0xFF9C8CC0), base: Color(0xFF4B3F63), deep: Color(0xFF1A1424)),
    weight: 1.0,
  ),
  Project(
    id: 'kanabhulo',
    title: 'Kanabhulo',
    kind: Kind.film,
    summary: 'A Bengali folk-horror short film',
    details: 'Kanabhulo, The Road That Forgets You, is a 3D Bengali folk-horror short animated in Blender '
        'with a voiceover made in ElevenLabs. The MP4 is published on GitHub Releases.',
    stack: ['Blender', 'ElevenLabs'],
    platform: 'Video, MP4',
    status: 'MP4 on GitHub Releases',
    subtitle: 'কানাভুলো · The Road That Forgets You',
    highlights: [
      '3D animation made in Blender',
      'Voiceover made with ElevenLabs',
      'Bengali folk horror',
    ],
    mark: Icons.movie_rounded,
    colors: MarbleColors(light: Color(0xFF6A9C90), base: Color(0xFF20403A), deep: Color(0xFF081613)),
    weight: 1.0,
  ),
  Project(
    id: 'asset-digger',
    title: 'Asset Digger',
    kind: Kind.app,
    summary: 'AssetRipper, ported to Android',
    details: "Asset Digger brings AssetRipper's Linux ARM64 build to Android behind an interface of its own. "
        'It decompiles Unity games on the phone and exports the result as a full ZIP that opens in the '
        'Unity editor.',
    stack: ['Android', 'AssetRipper'],
    platform: 'Android',
    status: 'APK on GitHub Releases',
    branch: 'assetripper-android',
    subtitle: 'Formerly AssetRipper Mobile',
    highlights: [
      "AssetRipper's ARM64 build running on Android",
      'Export a decompiled project as one ZIP',
      'Ready to import into Unity',
    ],
    mark: Icons.unarchive_rounded,
    colors: MarbleColors(light: Color(0xFFF5CF7A), base: Color(0xFFC98B2B), deep: Color(0xFF6B420C)),
    weight: 0.95,
  ),
  Project(
    id: 'cloud-pc',
    title: 'Cloud PC',
    kind: Kind.app,
    summary: 'A full PC desktop running on a phone',
    details: 'Cloud PC is a Flutter app that runs a complete PC desktop and PC software on an Android phone. '
        'It arrives fully set up, so there is nothing to configure by hand.',
    stack: ['Flutter'],
    platform: 'Android',
    status: 'Built in GitHub Actions',
    branch: 'cloud-pc',
    highlights: [
      'A complete desktop on the phone',
      'Runs desktop software',
      'Set up in advance, nothing to configure',
    ],
    mark: Icons.desktop_windows_rounded,
    colors: MarbleColors(light: Color(0xFF93CDD3), base: Color(0xFF3C7C86), deep: Color(0xFF133136)),
    weight: 0.95,
  ),
  Project(
    id: 'devdarshan',
    title: 'DevDarshan',
    kind: Kind.app,
    summary: 'Hindu devotional wallpapers, with an admin app',
    details: 'DevDarshan is a devotional wallpaper app with a separate admin app, built in React Native with '
        'a Kotlin native module and a Firebase backend. Cloud Functions process every upload into WebP '
        'previews, thumbnails and blur-up placeholders, and admin access is enforced on the server.',
    stack: ['React Native', 'Expo', 'Kotlin', 'Firebase'],
    platform: 'Android',
    status: 'Code on the main branch',
    branch: 'main',
    subtitle: 'देवदर्शन',
    highlights: [
      'Sets home and lock screen wallpapers separately',
      'Saves to the gallery with no storage permission on Android 10 and later',
      'WebP previews, thumbnails and blur-up placeholders',
      'Admin roles enforced by the backend',
    ],
    mark: Icons.temple_hindu_rounded,
    colors: MarbleColors(light: Color(0xFFFFC27C), base: Color(0xFFE8892F), deep: Color(0xFF8A3F0B)),
    weight: 0.95,
  ),
  Project(
    id: 'ninja',
    title: 'Ninja: Shadow Legacy',
    kind: Kind.game,
    summary: 'A portrait 2D action platformer',
    details: 'Ninja: Shadow Legacy is a 2D action platformer for Android played in portrait, built in Godot 4 '
        'from a written spec, using artist-made art and audio only. A one-tap GitHub Actions workflow '
        'builds and publishes the APK.',
    stack: ['Godot 4', 'GDScript'],
    platform: 'Android, portrait',
    status: 'APK on GitHub Releases',
    branch: 'ninja-shadow-legacy',
    highlights: [
      '2D action platforming in portrait',
      'Artist-made art and audio, nothing generated',
      'One-tap build and release workflow',
    ],
    mark: Icons.sports_martial_arts_rounded,
    colors: MarbleColors(
      light: Color(0xFF6E6E7C),
      base: Color(0xFF2B2B33),
      deep: Color(0xFF0C0C10),
      markTop: Color(0xFFFF7A66),
      markBottom: Color(0xFFD9412F),
    ),
    weight: 0.95,
  ),
  Project(
    id: 'zombie-strike',
    title: 'Zombie Strike',
    kind: Kind.game,
    summary: 'A first-person zombie shooter',
    details: 'Zombie Strike is a 3D first-person zombie shooter for Android, made in Unity and built entirely '
        'in GitHub Actions without a PC.',
    stack: ['Unity'],
    platform: 'Android',
    status: 'APK built in GitHub Actions',
    branch: 'zombie-strike',
    highlights: [
      '3D first-person shooting',
      'Unity builds that run in GitHub Actions',
      'Made without a PC',
    ],
    mark: Icons.coronavirus_rounded,
    colors: MarbleColors(light: Color(0xFFA6DC78), base: Color(0xFF4E8A2E), deep: Color(0xFF1A340C)),
    weight: 0.9,
  ),
  Project(
    id: 'arrow-flow',
    title: 'Arrow Flow',
    kind: Kind.game,
    summary: 'A minimal arrow puzzle game',
    details: 'Arrow Flow is a minimalist arrow puzzle game for Android in React Native and Expo, written to '
        'stay smooth on low-end and high-end phones alike.',
    stack: ['React Native', 'Expo'],
    platform: 'Android',
    status: 'Built in GitHub Actions',
    branch: 'arrow-flow-v2',
    highlights: [
      'Minimal arrow puzzles',
      'Smooth on low-end phones',
      'Built from its own product spec',
    ],
    mark: Icons.north_east_rounded,
    colors: MarbleColors(light: Color(0xFF8FE6D0), base: Color(0xFF2FA58C), deep: Color(0xFF0C443A)),
    weight: 0.85,
  ),
  Project(
    id: 'scary-aunty',
    title: 'Scary Aunty',
    kind: Kind.game,
    summary: "Escape the neighbour's three-floor house",
    details: 'Scary Aunty is a first-person horror escape game in Godot. The aunty next door has kidnapped '
        'you; break locks, find objects and solve puzzles across three floors to get out.',
    stack: ['Godot'],
    platform: 'Android',
    status: 'APK on GitHub Releases',
    branch: 'scary-aunty',
    highlights: [
      'A three-floor house to escape',
      'Locks, objects and puzzles',
      'PBR reflections and filmic tone mapping',
    ],
    mark: Icons.door_front_door_rounded,
    colors: MarbleColors(light: Color(0xFFE6CB78), base: Color(0xFFA7862F), deep: Color(0xFF47360C)),
    weight: 0.85,
  ),
  Project(
    id: 'traders-madness',
    title: "Trader's Madness",
    kind: Kind.game,
    summary: "Escape a binary trader's modern house",
    details: 'Trader\'s Madness is an escape-horror game in Unity 6. A binary trader has trapped you in his '
        'clean two-floor house with its wall of monitors; open the locks, remove the planks and enter the '
        'password on the main door. The house was built in Blender with real textures.',
    stack: ['Unity 6', 'Blender', 'Hyper3D Rodin'],
    platform: 'Android',
    status: 'APK on GitHub Releases',
    branch: 'traders-madness',
    highlights: [
      'A two-floor modern house',
      'Locks, planks and a door password',
      'A trading setup with a gaming PC and monitors',
    ],
    mark: Icons.trending_down_rounded,
    colors: MarbleColors(light: Color(0xFF86B8C6), base: Color(0xFF2E5D6B), deep: Color(0xFF0E2228)),
    weight: 0.85,
  ),
  Project(
    id: 'night-class',
    title: 'Night Class',
    kind: Kind.game,
    summary: 'School horror with a strict old teacher',
    details: 'Night Class is an original school horror game in Unity 6 for Android, with new code and '
        'assets. The enemy is a strict old teacher.',
    stack: ['Unity 6'],
    platform: 'Android',
    status: 'Built in GitHub Actions',
    branch: 'night-class',
    highlights: [
      'Original code and assets',
      'A strict old teacher as the enemy',
      'Real 3D models and textures',
    ],
    mark: Icons.menu_book_rounded,
    colors: MarbleColors(light: Color(0xFF80AA98), base: Color(0xFF2F5144), deep: Color(0xFF0F1E18)),
    weight: 0.8,
  ),
  Project(
    id: 'tradybaba',
    title: 'TradyBaba',
    kind: Kind.app,
    summary: 'Trading lessons in a black and green app',
    details: 'TradyBaba is a trading-education app made in Flutter, with a downloadable web version, in a '
        'black and green theme.',
    stack: ['Flutter', 'Web'],
    platform: 'Android and web',
    status: 'Flutter app and web build',
    highlights: [
      'Flutter app for Android',
      'A web version in a single file',
      'Black and green theme',
    ],
    mark: Icons.candlestick_chart_rounded,
    colors: MarbleColors(
      light: Color(0xFF4E7A5E),
      base: Color(0xFF1B3325),
      deep: Color(0xFF07120C),
      markTop: Color(0xFF9CF0B4),
      markBottom: Color(0xFF4FC274),
    ),
    weight: 0.8,
  ),
  Project(
    id: 'gml-cloud',
    title: 'GML Cloud',
    kind: Kind.app,
    summary: 'A cloud gaming simulator with console-style controls',
    details: 'GML Cloud is a fan-made cloud gaming simulator, written in Java for Android. It plays gameplay '
        'video behind console-style touch controls, then ends on a device-not-compatible screen. Made for '
        'personal use and not distributed.',
    stack: ['Java', 'Android SDK'],
    platform: 'Android',
    status: 'Personal build',
    branch: 'gml-cloud',
    highlights: [
      'A streaming-style game screen',
      'Console-style on-screen controls',
      'A scripted compatibility check at the end',
    ],
    mark: Icons.sports_esports_rounded,
    colors: MarbleColors(light: Color(0xFF86B6FF), base: Color(0xFF2563C9), deep: Color(0xFF0B2356)),
    weight: 0.8,
  ),
  Project(
    id: 'soul-eater-test',
    title: 'Soul Eater Test',
    kind: Kind.game,
    summary: 'One room, one locked door',
    details: 'Soul Eater Test is a first-person horror prototype in Godot: a single room with a locked door '
        'and nothing extra, using only new assets, real recorded sounds and a chalk font.',
    stack: ['Godot', 'Blender'],
    platform: 'Android',
    status: 'APK on GitHub Releases',
    branch: 'locked-room',
    subtitle: 'Formerly Locked Room',
    highlights: [
      'A single room and a locked door',
      'Only new assets',
      'Real sounds and a chalk font',
    ],
    mark: Icons.lock_rounded,
    colors: MarbleColors(light: Color(0xFFD08C6E), base: Color(0xFF8A4A33), deep: Color(0xFF34160C)),
    weight: 0.75,
  ),
  Project(
    id: 'grandma-game',
    title: 'The Grandma Game',
    kind: Kind.game,
    summary: 'A Granny-inspired horror game, first made in HTML5',
    details: 'The Grandma Game is a first-person horror game inspired by Granny. It began as an HTML5 game '
        'and was then rebuilt as a Godot 4 project.',
    stack: ['HTML5', 'Godot 4'],
    platform: 'Web, then Godot',
    status: 'Godot 4 project',
    highlights: [
      'First-person horror',
      'Started in HTML5',
      'Rebuilt in Godot 4',
    ],
    mark: Icons.elderly_woman_rounded,
    colors: MarbleColors(light: Color(0xFFC0B0D2), base: Color(0xFF7A6A8A), deep: Color(0xFF2F2639)),
    weight: 0.7,
  ),
  Project(
    id: 'flappy-3d',
    title: 'Flappy 3D',
    kind: Kind.game,
    summary: 'Flappy Bird, in three dimensions',
    details: 'Flappy 3D is a three-dimensional take on Flappy Bird, built in Godot to play on phones.',
    stack: ['Godot'],
    platform: 'Android',
    status: 'Godot project',
    highlights: [
      'Flappy Bird rules in 3D',
      'Touch controls for phones',
      'Built in Godot',
    ],
    mark: Icons.flutter_dash_rounded,
    colors: MarbleColors(light: Color(0xFFA2D8FB), base: Color(0xFF3B9BD9), deep: Color(0xFF114F7A)),
    weight: 0.65,
  ),
];

int countOf(Kind kind) => projects.where((p) => p.kind == kind).length;

/// How many projects use a tool, matched by name prefix ("Godot" counts
/// "Godot 4" too).
int usesOf(String tool) =>
    projects.where((p) => p.stack.any((s) => s.toLowerCase().startsWith(tool.toLowerCase()))).length;

const tools = <String>[
  'Godot',
  'Unity',
  'Flutter',
  'React Native',
  'Blender',
  'Supabase',
  'Firebase',
  'Hyper3D Rodin',
  'ElevenLabs',
];

/// Small numbers spelled out, for headlines: 23 -> "Twenty-three".
String spelled(int n) {
  const ones = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten',
    'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
  const tens = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
  String word;
  if (n < 0 || n > 99) {
    word = '$n';
  } else if (n < 20) {
    word = ones[n];
  } else {
    word = tens[n ~/ 10] + (n % 10 == 0 ? '' : '-${ones[n % 10]}');
  }
  return word[0].toUpperCase() + word.substring(1);
}
