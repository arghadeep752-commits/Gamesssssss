import 'package:flutter/material.dart';

/// Colours and text styles of the editor (a dark, dense desktop-editor look).
class G {
  static const bar = Color(0xFF191919); // top bar and status bar
  static const tabStrip = Color(0xFF1F1F1F);
  static const tabOff = Color(0xFF282828);
  static const panel = Color(0xFF383838); // inspector background
  static const list = Color(0xFF282828); // hierarchy / project / console background
  static const rowAlt = Color(0xFF2C2C2C);
  static const header = Color(0xFF3E3E3E); // component headers
  static const toolbar = Color(0xFF3C3C3C); // panel toolbars
  static const border = Color(0xFF161616);
  static const line = Color(0xFF242424);
  static const field = Color(0xFF2A2A2A);
  static const fieldBorder = Color(0xFF202020);
  static const button = Color(0xFF585858);
  static const buttonHi = Color(0xFF6A6A6A);
  static const buttonDown = Color(0xFF464646);
  static const sel = Color(0xFF2C5D87);
  static const selDim = Color(0xFF4A4A4A);
  static const hover = Color(0xFF454545);
  static const accent = Color(0xFF3A79BB);
  static const accentHi = Color(0xFF4C8FD9);
  static const text = Color(0xFFD2D2D2);
  static const textHi = Color(0xFFEEEEEE);
  static const textDim = Color(0xFF9C9C9C);
  static const textOff = Color(0xFF6E6E6E);
  static const error = Color(0xFFFF6B6B);
  static const warn = Color(0xFFFFC94A);
  static const ok = Color(0xFF6BCB77);
  static const prefab = Color(0xFF7FB2F0);
  static const axisX = Color(0xFFE5484D);
  static const axisY = Color(0xFF7DCE43);
  static const axisZ = Color(0xFF4A8BF5);
  static const playTint = Color(0x332D5A88);

  static const font = 'Inter';
  static const mono = 'JetBrainsMono';
  static const fs = 12.0;

  static TextStyle t({double size = fs, Color color = text, FontWeight weight = FontWeight.w400, double? height}) =>
      TextStyle(fontFamily: font, fontSize: size, color: color, fontWeight: weight, height: height ?? 1.25, letterSpacing: 0);
  static TextStyle m({double size = 12.5, Color color = text}) => TextStyle(fontFamily: mono, fontSize: size, color: color, height: 1.45);

  static ThemeData theme() {
    final base = ThemeData(brightness: Brightness.dark, useMaterial3: true, fontFamily: font);
    final btn = ButtonStyle(
      minimumSize: const WidgetStatePropertyAll(Size(0, 30)),
      padding: const WidgetStatePropertyAll(EdgeInsets.symmetric(horizontal: 12)),
      visualDensity: VisualDensity.compact,
      textStyle: WidgetStatePropertyAll(t(size: 12.5)),
      foregroundColor: const WidgetStatePropertyAll(text),
      overlayColor: const WidgetStatePropertyAll(sel),
      shape: const WidgetStatePropertyAll(RoundedRectangleBorder(borderRadius: BorderRadius.all(Radius.circular(3)))),
      iconSize: const WidgetStatePropertyAll(16),
      iconColor: const WidgetStatePropertyAll(textDim),
    );
    return base.copyWith(
      scaffoldBackgroundColor: panel,
      canvasColor: panel,
      colorScheme: const ColorScheme.dark(primary: accent, secondary: accentHi, surface: panel, onSurface: text, error: error),
      textTheme: base.textTheme.apply(fontFamily: font, bodyColor: text, displayColor: text),
      dividerColor: border,
      dividerTheme: const DividerThemeData(color: border, thickness: 1, space: 1),
      tooltipTheme: TooltipThemeData(textStyle: t(size: 11.5, color: textHi), decoration: BoxDecoration(color: const Color(0xFF111111), borderRadius: BorderRadius.circular(3)), waitDuration: const Duration(milliseconds: 600)),
      scrollbarTheme: ScrollbarThemeData(thickness: const WidgetStatePropertyAll(6), radius: const Radius.circular(3), thumbColor: WidgetStatePropertyAll(Colors.white.withValues(alpha: 0.22))),
      textSelectionTheme: TextSelectionThemeData(cursorColor: textHi, selectionColor: sel.withValues(alpha: 0.85), selectionHandleColor: accentHi),
      menuTheme: MenuThemeData(style: MenuStyle(
        backgroundColor: const WidgetStatePropertyAll(Color(0xFF2B2B2B)),
        surfaceTintColor: const WidgetStatePropertyAll(Colors.transparent),
        elevation: const WidgetStatePropertyAll(8),
        padding: const WidgetStatePropertyAll(EdgeInsets.symmetric(vertical: 4)),
        shape: const WidgetStatePropertyAll(RoundedRectangleBorder(side: BorderSide(color: Color(0xFF151515)), borderRadius: BorderRadius.all(Radius.circular(4)))),
      )),
      menuBarTheme: const MenuBarThemeData(style: MenuStyle(
        backgroundColor: WidgetStatePropertyAll(Colors.transparent),
        surfaceTintColor: WidgetStatePropertyAll(Colors.transparent),
        elevation: WidgetStatePropertyAll(0),
        padding: WidgetStatePropertyAll(EdgeInsets.zero),
        shape: WidgetStatePropertyAll(RoundedRectangleBorder()),
      )),
      menuButtonTheme: MenuButtonThemeData(style: btn.copyWith(minimumSize: const WidgetStatePropertyAll(Size(0, 32)), padding: const WidgetStatePropertyAll(EdgeInsets.symmetric(horizontal: 12)))),
      textButtonTheme: TextButtonThemeData(style: btn),
      dialogTheme: const DialogThemeData(backgroundColor: panel, surfaceTintColor: Colors.transparent, shape: RoundedRectangleBorder(side: BorderSide(color: border), borderRadius: BorderRadius.all(Radius.circular(5)))),
      snackBarTheme: SnackBarThemeData(backgroundColor: const Color(0xFF2B2B2B), contentTextStyle: t(color: textHi), behavior: SnackBarBehavior.floating),
      progressIndicatorTheme: const ProgressIndicatorThemeData(color: accentHi, linearTrackColor: field),
      checkboxTheme: CheckboxThemeData(visualDensity: VisualDensity.compact, materialTapTargetSize: MaterialTapTargetSize.shrinkWrap, side: const BorderSide(color: Color(0xFF7A7A7A))),
      sliderTheme: const SliderThemeData(trackHeight: 2, thumbShape: RoundSliderThumbShape(enabledThumbRadius: 6), overlayShape: RoundSliderOverlayShape(overlayRadius: 12), activeTrackColor: Color(0xFF8A8A8A), inactiveTrackColor: Color(0xFF5A5A5A), thumbColor: Color(0xFFDDDDDD)),
      pageTransitionsTheme: const PageTransitionsTheme(builders: {TargetPlatform.android: FadeUpwardsPageTransitionsBuilder()}),
    );
  }
}

/// Icon names used by the editor core (forms.js / main.js) mapped to Material icons.
IconData gIcon(String? name) {
  switch (name) {
    case 'nocode': return Icons.auto_awesome;
    case 'cube': return Icons.view_in_ar_outlined;
    case 'prefab': return Icons.view_in_ar;
    case 'transform': return Icons.open_with;
    case 'rect': return Icons.crop_free;
    case 'camera': return Icons.videocam_outlined;
    case 'light': return Icons.lightbulb_outline;
    case 'audio': return Icons.volume_up_outlined;
    case 'rigidbody': return Icons.fitness_center;
    case 'collider': return Icons.crop_square;
    case 'meshrenderer': return Icons.grid_on;
    case 'meshfilter': return Icons.change_history;
    case 'sprite': return Icons.image_outlined;
    case 'particles': return Icons.auto_awesome;
    case 'anim': return Icons.animation;
    case 'animator': return Icons.account_tree_outlined;
    case 'line': return Icons.timeline;
    case 'nav': return Icons.near_me_outlined;
    case 'ui': return Icons.web_asset;
    case 'component': return Icons.extension_outlined;
    case 'script': return Icons.code;
    case 'material': return Icons.circle;
    case 'texture': return Icons.image_outlined;
    case 'model': return Icons.category_outlined;
    case 'scene': return Icons.landscape_outlined;
    case 'folder': return Icons.folder;
    case 'text': return Icons.article_outlined;
    case 'font': return Icons.font_download_outlined;
    case 'physicmat': return Icons.sports_volleyball_outlined;
    case 'file': return Icons.insert_drive_file_outlined;
    case 'none': return Icons.block;
    case 'play': return Icons.play_arrow;
    case 'stop': return Icons.stop;
    default: return Icons.insert_drive_file_outlined;
  }
}

Color gIconColor(String? name) {
  switch (name) {
    case 'prefab': return G.prefab;
    case 'folder': return const Color(0xFFC9B27C);
    case 'script': return const Color(0xFF8FD36B);
    case 'scene': return const Color(0xFFB7B7B7);
    case 'material': return const Color(0xFFBFC7D5);
    case 'texture': return const Color(0xFF7FC4E8);
    case 'audio': return const Color(0xFFE8B86B);
    case 'model': return const Color(0xFF7FB2F0);
    case 'animator': case 'anim': return const Color(0xFFB59BF0);
    case 'light': return const Color(0xFFF3D36B);
    case 'camera': return const Color(0xFFB7B7B7);
    default: return const Color(0xFFB4B4B4);
  }
}
