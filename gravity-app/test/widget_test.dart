import 'package:flutter_test/flutter_test.dart';
import 'package:gamemaker/widgets.dart';

void main() {
  test('number formatting', () {
    expect(fmtNum(1.0), '1');
    expect(fmtNum(0.25), '0.25');
    expect(fmtNum(3.14159265), '3.14159');
    expect(fmtNum(-0.000001), '0');
  });
  test('numbers shortened for narrow fields', () {
    expect(fitNum(0.3655842, 4), '0.37');
    expect(fitNum(-1.3376070, 4), '-1.3');
    expect(fitNum(125.5, 4), '126');
    expect(fitNum(0.5, 4), '0.5');
    expect(fitNum(10, 3), '10');
    expect(fitNum(-0.0001, 4), '0');
  });
}
