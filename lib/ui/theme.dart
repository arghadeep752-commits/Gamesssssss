// Neutral graphite throughout: the interface stays colourless so the photo is the only colour on screen.
import 'package:flutter/widgets.dart';

abstract final class C {
  static const canvas = Color(0xFF1D1D1D), panel = Color(0xFF282828), raised = Color(0xFF353535), line = Color(0xFF474747), dim = Color(0xFF9C9C9C), soft = Color(0xFFC9C9C9), text = Color(0xFFF2F2F2), ink = Color(0xFF1A1A1A), warn = Color(0xFFE07A5F);
}
abstract final class T {
  static const _t = TextStyle(fontFamily: 'Anek', color: C.text, height: 1.25, decoration: TextDecoration.none, fontFeatures: [FontFeature.tabularFigures()]);
  static final title = _t.copyWith(fontSize: 26, fontWeight: FontWeight.w600, height: 1.1, letterSpacing: -.3), head = _t.copyWith(fontSize: 18, fontWeight: FontWeight.w600), body = _t.copyWith(fontSize: 15), label = _t.copyWith(fontSize: 14), strong = _t.copyWith(fontSize: 14, fontWeight: FontWeight.w600), small = _t.copyWith(fontSize: 12.5, color: C.dim), value = _t.copyWith(fontSize: 14, fontWeight: FontWeight.w500);
}
const kBandColours = [Color(0xFFD9544D), Color(0xFFDE8A3E), Color(0xFFD9C14A), Color(0xFF6FA85A), Color(0xFF52AFAF), Color(0xFF4F7FC6), Color(0xFF8A6BC2), Color(0xFFC25E9B)];
const kBandNames = ['Red', 'Orange', 'Yellow', 'Green', 'Aqua', 'Blue', 'Purple', 'Magenta'];
