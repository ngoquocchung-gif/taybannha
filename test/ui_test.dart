import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sudoku_app/app/app_services.dart';
import 'package:sudoku_app/app/sudoku_app.dart';
import 'package:sudoku_app/core/app_icons.dart';
import 'package:sudoku_app/core/l10n_ext.dart';
import 'package:sudoku_app/core/theme/app_palette.dart';
import 'package:sudoku_app/data/models/app_settings.dart';
import 'package:sudoku_app/features/gameplay/result_view.dart';
import 'package:sudoku_app/features/gameplay/sudoku_board.dart';
import 'package:sudoku_app/l10n/app_localizations.dart';

import 'package:sudoku_app/widgets/ad_banner.dart';

import 'fakes.dart';

const _sizes = <Size>[
  Size(320, 568),
  Size(360, 640),
  Size(393, 852),
  Size(412, 915),
  Size(600, 960),
  Size(800, 1280),
  Size(568, 320),
  Size(915, 412),
];

double _contrast(Color a, Color b) {
  final x = a.computeLuminance();
  final y = b.computeLuminance();
  return (x > y ? x + 0.05 : y + 0.05) / (x > y ? y + 0.05 : x + 0.05);
}

void main() {
  late AppServices services;
  late FakeAds ads;

  setUp(() => SharedPreferences.setMockInitialValues(<String, Object>{}));

  /// Dùng font thật để kiểm tra tràn chữ sát với thiết bị.
  setUpAll(() async {
    final loader = FontLoader('Inter')
      ..addFont(rootBundle.load('assets/fonts/Inter-Regular.ttf'))
      ..addFont(rootBundle.load('assets/fonts/Inter-SemiBold.ttf'));
    await loader.load();
    await (FontLoader('Bricolage')
          ..addFont(
              rootBundle.load('assets/fonts/BricolageGrotesque-Bold.ttf')))
        .load();
  });

  Future<void> launch(
    WidgetTester tester, {
    Size size = const Size(393, 852),
    double textScale = 1,
    AppSettings settings = const AppSettings(tutorialSeen: true, reduceMotion: true),
    bool withAds = false,
    Map<String, Object?> flags = const <String, Object?>{},
  }) async {
    tester.view
      ..devicePixelRatio = 1
      ..physicalSize = size;
    tester.platformDispatcher.textScaleFactorTestValue = textScale;
    addTearDown(tester.view.reset);
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    ads = FakeAds();
    services = testServices(
      ads: withAds ? ads : null,
      config: FakeConfig(<String, Object?>{'ads_enabled': 'true', ...flags}),
    );
    await services.loadLocal();
    await services.settings.update(settings);
    services.settings.refreshTheme(premium: false);
    if (withAds) {
      await services.startOnline();
    }
    await tester.pumpWidget(SudokuApp(services: services));
    await tester.pumpAndSettle();
  }

  /// Gỡ cây widget trước khi hủy dịch vụ để không còn Timer treo.
  Future<void> close(WidgetTester tester) async {
    await tester.pumpWidget(const SizedBox());
    await tester.pump(const Duration(seconds: 1));
    services.dispose();
  }

  Future<void> tap(WidgetTester tester, Finder finder) async {
    await tester.ensureVisible(finder);
    await tester.pumpAndSettle();
    await tester.tap(finder);
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 600));
  }

  for (final size in _sizes) {
    for (final scale in <double>[1, 1.3, 2]) {
      testWidgets(
          'không tràn: ${size.width.toInt()}x${size.height.toInt()} chữ $scale',
          (tester) async {
        await launch(
          tester,
          size: size,
          textScale: scale,
          // Tiếng Đức có chuỗi dài nhất.
          settings: AppSettings(
            tutorialSeen: true, languageTag: 'de',
            reduceMotion: true,
            brightness:
                scale == 1.3 ? AppBrightness.dark : AppBrightness.light,
          ),
        );
        for (final icon in <IconData>[
          AppIcons.calendar,
          AppIcons.journey,
          AppIcons.stats,
          AppIcons.home,
        ]) {
          await tester.tap(find.byIcon(icon).last);
          await tester.pumpAndSettle();
        }
        await tap(tester, find.byKey(const Key('play-daily')));

        final board = tester.getSize(find.byType(SudokuBoard));
        expect(board.width, moreOrLessEquals(board.height, epsilon: 0.5));
        final screen = Offset.zero & size;
        for (var digit = 1; digit <= 9; digit++) {
          final rect = tester.getRect(find.byKey(Key('digit-$digit')));
          expect(rect.overlaps(tester.getRect(find.byType(SudokuBoard))),
              isFalse);
          if (size.height > size.width) {
            expect(screen.contains(rect.bottomRight), isTrue);
          }
        }
        await close(tester);
      });
    }
  }

  testWidgets('mọi ngôn ngữ dựng được trang chủ và màn chơi', (tester) async {
    for (final tag in languageNames.keys) {
      SharedPreferences.setMockInitialValues(<String, Object>{});
      await launch(
        tester,
        size: const Size(360, 640),
        settings: AppSettings(languageTag: tag, reduceMotion: true),
      );
      await tap(tester, find.byKey(const Key('play-daily')));
      expect(find.byType(SudokuBoard), findsOneWidget);
      await close(tester);
    }
  });

  testWidgets('chơi, tạm dừng che bàn, thoát rồi chơi tiếp', (tester) async {
    await launch(tester);
    expect(find.byKey(const Key('continue')), findsNothing);
    await tap(tester, find.byKey(const Key('new-game')));
    await tap(tester, find.byKey(const Key('difficulty-beginner')));
    await tester.pump(const Duration(milliseconds: 600));
    expect(find.byType(SudokuBoard), findsOneWidget);

    await tap(tester, find.byKey(const Key('pause')));
    expect(find.byType(SudokuBoard), findsNothing);
    await tap(tester, find.byKey(const Key('resume')));
    expect(find.byType(SudokuBoard), findsOneWidget);

    await tester.tap(find.byIcon(AppIcons.back));
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('continue')), findsOneWidget);
    await close(tester);
  });

  testWidgets('giải xong: kết quả, thống kê và ván tiếp theo', (tester) async {
    await launch(tester);
    await tap(tester, find.byIcon(AppIcons.journey).last);
    await tap(tester, find.byKey(const Key('level-1')));
    final board = tester.widget<SudokuBoard>(find.byType(SudokuBoard));
    final game = board.controller;
    for (var cell = 0; cell < 81; cell++) {
      if (game.puzzle.valueOf(cell) != 0) continue;
      game
        ..tapCell(cell)
        ..tapDigit(game.puzzle.solutionOf(cell));
    }
    await tester.pump(const Duration(milliseconds: 600));
    await tester.pumpAndSettle();
    expect(find.byType(ResultView), findsOneWidget);
    expect(services.progress.data.journey[1]!.stars, 3);
    // Ván thắng đầu mở nhiều thành tích; hai nút vẫn phải thấy ngay.
    expect(services.progress.data.achievements.length, greaterThan(2));
    expect(find.byKey(const Key('go-home')).hitTestable(), findsOneWidget);
    expect(find.byKey(const Key('play-next')).hitTestable(), findsOneWidget);

    await tap(tester, find.byKey(const Key('play-next')));
    await tester.pumpAndSettle();
    expect(find.byType(SudokuBoard), findsOneWidget);
    expect(
      tester
          .widget<SudokuBoard>(find.byType(SudokuBoard))
          .controller
          .session
          .slot
          .level,
      2,
    );
    await close(tester);
  });

  testWidgets('gợi ý thông minh hiện lời giải thích', (tester) async {
    await launch(tester);
    await tap(tester, find.byKey(const Key('play-daily')));
    await tap(tester, find.byKey(const Key('hint')));
    await tester.pumpAndSettle();
    await tap(tester, find.byKey(const Key('help-smart')));
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('help-close')), findsOneWidget);
    await tap(tester, find.byKey(const Key('help-close')));
    expect(find.byKey(const Key('help-close')), findsNothing);
    await close(tester);
  });

  testWidgets('nút đóng gợi ý nằm trên một dòng ở mọi ngôn ngữ',
      (tester) async {
    for (final locale in AppLocalizations.supportedLocales) {
      for (final size in const <Size>[Size(393, 700), Size(320, 568), Size(568, 320)]) {
        SharedPreferences.setMockInitialValues(<String, Object>{});
        await launch(
          tester,
          size: size,
          settings: AppSettings(
            tutorialSeen: true,
            reduceMotion: true,
            languageTag: locale.toLanguageTag(),
          ),
        );
        await tap(tester, find.byKey(const Key('play-daily')));
        await tap(tester, find.byKey(const Key('hint')));
        await tester.pumpAndSettle();
        await tap(tester, find.byKey(const Key('help-smart')));
        await tester.pumpAndSettle();
        final button = find.byKey(const Key('help-close'));
        final label = find.descendant(of: button, matching: find.byType(Text));
        // Chiều cao theo dòng chữ thật; FittedBox chỉ thu nhỏ, không ngắt chữ.
        expect(tester.getSize(label).height, lessThan(30), reason: '$locale $size');
        final shown = tester.getRect(label).height;
        expect(shown, greaterThan(10), reason: 'chữ quá nhỏ: $locale $size');
        expect(tester.takeException(), isNull, reason: '$locale $size');
        await close(tester);
      }
    }
  });

  testWidgets('banner bàn chơi tách khỏi bàn phím và không ép bàn nhỏ lại',
      (tester) async {
    Future<Size> boardSize({required bool banner}) async {
      SharedPreferences.setMockInitialValues(<String, Object>{});
      await launch(tester,
          size: const Size(412, 915),
          withAds: true,
          flags: <String, Object?>{
            'game_banner_enabled': '$banner',
            'shell_banner_enabled': 'false',
          });
      await tap(tester, find.byKey(const Key('play-daily')));
      await tester.pumpAndSettle();
      await tester.pump(AdBanner.settle);
      await tester.pump();
      return tester.getSize(find.byType(SudokuBoard));
    }

    final without = await boardSize(banner: false);
    expect(find.byKey(const Key('fake-banner')), findsNothing);
    await close(tester);

    final with_ = await boardSize(banner: true);
    expect(with_, without);
    final ad = tester.getRect(find.byKey(const Key('fake-banner')));
    final board = tester.getRect(find.byType(SudokuBoard));
    final digit = tester.getRect(find.byKey(const Key('digit-1')));
    expect(ad.bottom, lessThanOrEqualTo(board.top));
    // Ở mép trên cùng, phía trên thanh tiêu đề.
    expect(
      ad.bottom,
      lessThan(tester.getRect(find.byKey(const Key('pause'))).top),
    );
    expect((digit.top - ad.bottom).abs(), greaterThan(200));

    services.ads.setPremium(true);
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('fake-banner')), findsNothing);
    expect(ads.bannersAlive, 0);
    await close(tester);
  });

  testWidgets('màn hình nhỏ thì ẩn banner bàn chơi', (tester) async {
    await launch(tester,
        size: const Size(320, 568),
        withAds: true,
        flags: <String, Object?>{
          'game_banner_enabled': 'true',
          'shell_banner_enabled': 'false',
        });
    await tap(tester, find.byKey(const Key('play-daily')));
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('fake-banner')), findsNothing);
    await close(tester);
  });

  test('mọi chủ đề đạt độ tương phản dễ đọc', () {
    for (final id in AppThemeId.values) {
      for (final brightness in Brightness.values) {
        final p = AppPalette.resolve(id, brightness);
        final name = '${id.name} ${brightness.name}';
        void check(Color a, Color b, double minimum) =>
            expect(_contrast(a, b), greaterThanOrEqualTo(minimum),
                reason: name);
        check(p.text, p.background, 7);
        check(p.text, p.selected, 4.5);
        check(p.textSecondary, p.surface, 4.5);
        check(p.onPrimary, p.primary, 4.5);
        check(p.player, p.surface, 4.5);
        check(p.player, p.selected, 3);
        check(p.error, p.selected, 3);
        check(p.onHero, p.hero, 4.5);
        check(p.heroMuted, p.hero, 4.5);
        check(p.onAccent, p.accent, 4.5);
        if (id == AppThemeId.plum) check(p.gold, p.surface, 3);
        for (var digit = 1; digit <= 9; digit++) {
          check(p.dot(digit), p.surface, 3);
          // Chỉ trang trí: tiến độ đã ghi bằng chữ ngay bên cạnh.
          check(p.heroDot(digit), p.hero, 1.9);
        }
      }
    }
  });

  test('chọn ngôn ngữ theo thiết bị, mặc định tiếng Anh', () {
    const supported = AppLocalizations.supportedLocales;
    Locale pick(Locale locale) => resolveLocale(<Locale>[locale], supported);
    expect(supported.length, languageNames.length);
    expect(pick(const Locale('vi', 'VN')).languageCode, 'vi');
    expect(pick(const Locale('pt', 'PT')).languageCode, 'pt');
    expect(pick(const Locale('zh', 'TW')).scriptCode, 'Hant');
    expect(pick(const Locale('zh', 'CN')).scriptCode, isNull);
    expect(pick(const Locale('sv')).languageCode, 'en');
    expect(resolveLocale(null, supported).languageCode, 'en');
  });
}
