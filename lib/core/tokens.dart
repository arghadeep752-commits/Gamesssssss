// Design tokens. Built with the unslop rules (unslop by Damir Sokolovsky,
// @heydamir, CC BY 4.0): one warm neutral ramp, three text roles, one accent
// used rarely, a 4px spacing grid, one easing curve and a few durations.
//
// Direction
//   Product:   a pocket portfolio of Kabir's games and apps for people
//              deciding whether to hire or work with him.
//   Character: warm, exact, a little mischievous.
//   World:     glass on warm paper. A magnifying lens and glass marbles
//              resting on a blush-cream desk.
//   Moments:   the liquid-glass lens that carries his name, and the pile of
//              project marbles, each a glossy sphere with its project's mark.
//   Signature: the lens ring. It is the dome you swipe, the marker above his
//              name, and the opening every project page arrives through.
import 'package:flutter/animation.dart';
import 'package:flutter/painting.dart';

abstract final class Palette {
  // Surfaces: one warm ramp. The page carries a small tone shift from top to
  // bottom inside the same hue, nothing more.
  static const pageTop = Color(0xFFF3DCD1);
  static const page = Color(0xFFF5E4DA);
  static const pageBottom = Color(0xFFF7EAE3);
  static const card = Color(0xFFFBF4EF);
  static const raised = Color(0xFFEEDDD3);
  static const well = Color(0xFFF0DFD5);

  // Text roles.
  static const text = Color(0xFF2B2420);
  static const text2 = Color(0xFF685C54);
  static const text3 = Color(0xFF72655C);

  // Hairlines are the text colour at 8%.
  static const hairline = Color(0x142B2420);
  static const hairlineStrong = Color(0x242B2420);

  // One accent, ember, for the few things that matter.
  static const accent = Color(0xFFB5482A);
  static const accentInk = Color(0xFFA03E22);

  // Primary action: warm near-black with off-white text, like the reel.
  static const dark = Color(0xFF1F1A17);
  static const onDark = Color(0xFFFBF4EF);

  // Shadows stay neutral and soft.
  static const shadow = Color(0xFF5A3A2E);

  /// Page colour at a vertical fraction of the screen (0 top, 1 bottom).
  static Color pageAt(double t) {
    final c = t < 0.0 ? 0.0 : (t > 1.0 ? 1.0 : t);
    return c < 0.5
        ? Color.lerp(pageTop, page, c * 2)!
        : Color.lerp(page, pageBottom, (c - 0.5) * 2)!;
  }
}

abstract final class Space {
  static const s4 = 4.0;
  static const s8 = 8.0;
  static const s12 = 12.0;
  static const s16 = 16.0;
  static const s20 = 20.0;
  static const s24 = 24.0;
  static const s32 = 32.0;
  static const s40 = 40.0;
  static const s48 = 48.0;
  static const s64 = 64.0;
  static const s80 = 80.0;

  /// Page edge on phones.
  static const edge = 24.0;
}

abstract final class Radii {
  static const tag = 6.0;
  static const control = 10.0;
  static const card = 16.0;
  static const panel = 20.0;
}

abstract final class Motion {
  /// The one easing curve, cubic-bezier(0.22, 1, 0.36, 1).
  static const ease = Cubic(0.22, 1, 0.36, 1);
  static const feedback = Duration(milliseconds: 160);
  static const menu = Duration(milliseconds: 200);
  static const enter = Duration(milliseconds: 420);
  static const stagger = Duration(milliseconds: 50);
}
