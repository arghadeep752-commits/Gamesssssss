import 'package:flutter_test/flutter_test.dart';
import 'package:gamemaker/widgets.dart';

void main() {
  test('number formatting', () {
    expect(fmtNum(1.0), '1');
    expect(fmtNum(0.25), '0.25');
    expect(fmtNum(3.14159265), '3.14159');
    expect(fmtNum(-0.000001), '0');
  });
}
