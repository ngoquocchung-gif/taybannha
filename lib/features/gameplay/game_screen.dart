import 'dart:async';
import 'dart:math';

import 'package:flutter/material.dart';

import '../../app/app_services.dart';
import '../../core/app_icons.dart';
import '../../core/format.dart';
import '../../core/l10n_ext.dart';
import '../../core/theme/app_palette.dart';
import '../../core/theme/app_theme.dart';
import '../../data/models/app_settings.dart';
import '../../data/models/game_session.dart';
import '../../l10n/app_localizations.dart';
import '../../services/ads/ad_config.dart';
import '../../services/ads/reward_ledger.dart';
import '../../widgets/ad_banner.dart';
import '../../widgets/board_lines.dart';
import '../../widgets/common.dart';
import '../../widgets/nine_dots.dart';
import '../../widgets/title_text.dart';
import '../../widgets/rewarded_flow.dart';
import '../premium/premium_screen.dart';
import '../tutorial/tutorial_screen.dart';
import 'celebration.dart';
import 'coach.dart';
import 'game_controller.dart';
import 'game_controls.dart';
import 'game_launcher.dart';
import 'help_sheet.dart';
import 'result_view.dart';
import 'sudoku_board.dart';

enum _MenuAction { restart, fillNotes, tutorial }

/// Màn chơi. Logic nằm trong [GameController].
class GameScreen extends StatefulWidget {
  const GameScreen({
    super.key,
    required this.session,
    required this.isNew,
    this.guided = false,
  });

  final GameSession session;
  final bool isNew;

  /// Có hướng dẫn từng bước trên bàn. Ván này không có quảng cáo.
  final bool guided;

  @override
  State<GameScreen> createState() => _GameScreenState();
}

class _GameScreenState extends State<GameScreen> with WidgetsBindingObserver {
  late final AppServices _services = AppScope.of(context);
  late final GameController _game = GameController(
    services: _services,
    session: widget.session,
  );
  SudokuBoard? _boardView;
  bool? _boardStill;
  bool _helpRead = false;
  bool _leaving = false;
  bool _limitDialogOpen = false;
  bool _introOpen = false;

  /// Đã ăn mừng xong, được phép hiện kết quả.
  bool _celebrated = false;
  bool _adShown = false;
  bool _offerDouble = false;
  bool _askReminder = false;
  bool _offerRemoveAds = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _game
      ..open(isNew: widget.isNew)
      ..addListener(_onGame);
    if (widget.guided) _game.startCoach();
    if (_game.status == GameStatus.outOfLives) _onGame();
    _services.ads
      ..enterGame()
      ..warmUp(AdPlacement.rewardHint)
      ..warmUpInterstitial();
    if (widget.session.slot.mode == GameMode.daily) {
      _services.ads.warmUp(AdPlacement.rewardDouble);
    }
    if (widget.session.slot.mode == GameMode.classic) {
      unawaited(
        _services.puzzles.prepareNext(widget.session.puzzle.difficulty),
      );
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _services.ads.leaveGame();
    _game
      ..removeListener(_onGame)
      ..dispose();
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) =>
      _game.setForeground(state == AppLifecycleState.resumed);

  void _onGame() {
    if (_game.hint == null && _game.mistake == null) _helpRead = false;
    if (_game.status == GameStatus.outOfLives && !_limitDialogOpen) {
      _limitDialogOpen = true;
      WidgetsBinding.instance.addPostFrameCallback((_) => _outOfLives());
    }
    if (_game.needsLimitIntro && !_introOpen) {
      _introOpen = true;
      WidgetsBinding.instance.addPostFrameCallback((_) => _explainLimit());
    }
  }

  /// Người mới được bật sẵn giới hạn lỗi, nên giải thích ngay lần sai đầu và
  /// cho tắt tại chỗ.
  Future<void> _explainLimit() => _held(() async {
    if (!mounted) return;
    final l = context.l10n;
    final keep = await showDialog<bool>(
      context: context,
      builder: (dialog) => AlertDialog(
        scrollable: true,
        title: Text(l.mistakeLimitSetting),
        content: Text(l.limitIntro),
        actionsOverflowButtonSpacing: Gap.s,
        actions: <Widget>[
          TextButton(
            key: const Key('limit-off'),
            onPressed: () => Navigator.of(dialog).pop(false),
            child: Text(l.turnOffLimit),
          ),
          FilledButton(
            key: const Key('limit-keep'),
            onPressed: () => Navigator.of(dialog).pop(true),
            child: Text(l.gotIt),
          ),
        ],
      ),
    );
    await _services.settings.update(
      _services.settings.value.copyWith(
        limitExplained: true,
        mistakeLimit: keep ?? true,
      ),
    );
    _introOpen = false;
    if (mounted) setState(() {});
  });

  /// Ăn mừng xong: chắc chắn kết quả đã lưu rồi mới xét quảng cáo, sau đó mới
  /// tới màn kết quả. Hai nút ở màn kết quả không bao giờ kèm quảng cáo.
  Future<void> _afterCelebration() async {
    await _game.record();
    if (!mounted) return;
    final ads = _services.ads;
    final shownHere =
        _game.finishedHere &&
        !_game.recordFailed &&
        (ModalRoute.of(context)?.isCurrent ?? false);
    if (shownHere && !widget.guided) {
      // Có quà để nhân đôi thì nhường chỗ cho lời mời đó: không ép xem hai
      // quảng cáo toàn màn hình liền nhau.
      _offerDouble =
          (_game.result?.isDailyGift ?? false) &&
          !_services.isPremium &&
          _game.giftAdded > 0 &&
          ads.ledger.walletRoom >= _game.giftAdded &&
          ads.isReady(AdPlacement.rewardDouble);
      if (_offerDouble) {
        ads.logSkipped('reward_offer');
      } else {
        _adShown = await ads.maybeShowInterstitial();
      }
    }
    if (!mounted) return;
    if (shownHere) _chooseInvite();
    setState(() => _celebrated = true);
  }

  /// Mỗi lượt kết quả có tối đa một lời mời ngoài quảng cáo, và không lời mời
  /// nào chen vào lượt vừa có xen kẽ, trừ lối vào "Bỏ quảng cáo".
  void _chooseInvite() {
    final result = _game.result;
    if (result == null) return;
    if (_adShown) {
      _offerRemoveAds =
          !_services.isPremium &&
          _services.premium.storeConfigured &&
          _services.prompts.canOfferRemoveAds;
      if (_offerRemoveAds) {
        unawaited(_services.prompts.recordRemoveAds());
        _services.analytics.logEvent('remove_ads_offer_shown');
      }
      return;
    }
    if (result.isDailyGift && _services.reminders.shouldAsk) {
      _askReminder = true;
    } else if (!_offerDouble &&
        (result.stars == 3 || result.isNewBest) &&
        _services.review != null &&
        _services.prompts.canAskReview(_services.progress.data.wins)) {
      unawaited(_requestReview());
    }
  }

  /// Gọi hộp đánh giá của Google sau khi người chơi đã thấy kết quả. Không
  /// hỏi thêm câu nào trước đó.
  Future<void> _requestReview() async {
    await Future<void>.delayed(const Duration(seconds: 1));
    if (!mounted || !(ModalRoute.of(context)?.isCurrent ?? false)) return;
    unawaited(_services.prompts.recordReview());
    _services.analytics.logEvent('review_prompted');
    try {
      await _services.review!.request();
    } catch (_) {
      // Không có Google Play thì thôi.
    }
  }

  Future<void> _answerReminder(bool accepted) async {
    setState(() => _askReminder = false);
    final reminders = _services.reminders;
    if (!accepted) return reminders.dismissAsk();
    final allowed = await reminders.enable();
    if (!allowed && mounted) {
      showMessage(context, context.l10n.reminderBlocked);
    }
  }

  Future<void> _openHint() async {
    await openHelp(context, _game);
    _game.coachHintSeen();
  }

  /// Nhân đôi đúng số vừa nhận, không quá chỗ còn lại của ví.
  Future<void> _doubleGift() async {
    final amount = min(_game.giftAdded, _services.ads.ledger.walletRoom);
    final earned = await offerReward(
      context,
      placement: AdPlacement.rewardDouble,
      creditKey: RewardLedger.walletKey,
      amount: amount,
      title: context.l10n.doubleGift,
      message: context.l10n.hintViaAd(amount),
    );
    if (earned && mounted) setState(() => _offerDouble = false);
  }

  /// Chạy [action] với đồng hồ dừng.
  Future<void> _held(Future<void> Function() action) async {
    _game.hold();
    try {
      await action();
    } finally {
      _game.release();
    }
  }

  Future<void> _outOfLives() async {
    while (mounted && _game.status == GameStatus.outOfLives) {
      final canContinue =
          _services.isPremium ||
          _services.ads.isConfigured(AdPlacement.rewardContinue) ||
          _services.ads.ledger.creditsFor(_game.continueCreditKey) > 0;
      final l = context.l10n;
      final choice = await showDialog<String>(
        context: context,
        barrierDismissible: false,
        builder: (dialog) => PopScope<Object?>(
          canPop: false,
          child: AlertDialog(
            scrollable: true,
            icon: const Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: <Widget>[
                NineDot(4, size: 34, fill: 0),
                SizedBox(width: Gap.s),
                NineDot(4, size: 34, fill: 0),
                SizedBox(width: Gap.s),
                NineDot(4, size: 34, fill: 0),
              ],
            ),
            title: Text(l.gameOverTitle),
            content: Text(l.gameOverMessage),
            actionsOverflowButtonSpacing: Gap.s,
            actions: <Widget>[
              TextButton(
                onPressed: () => Navigator.of(dialog).pop('home'),
                child: Text(l.backHome),
              ),
              OutlinedButton(
                onPressed: () => Navigator.of(dialog).pop('restart'),
                child: Text(l.restartGame),
              ),
              if (canContinue)
                FilledButton(
                  onPressed: () => Navigator.of(dialog).pop('continue'),
                  child: Text(l.keepPlaying),
                ),
            ],
          ),
        ),
      );
      if (!mounted) return;
      switch (choice) {
        case 'restart':
          _game.restart();
        case 'continue':
          final ready =
              _services.isPremium ||
              await offerReward(
                context,
                placement: AdPlacement.rewardContinue,
                creditKey: _game.continueCreditKey,
                title: l.keepPlaying,
                message: l.continueViaAd,
              );
          if (ready && mounted) await _game.continueAfterLimit();
        default:
          _goHome();
          return;
      }
    }
    _limitDialogOpen = false;
  }

  void _goHome() {
    unawaited(_game.save());
    Navigator.of(context).popUntil((route) => route.isFirst);
  }

  Future<void> _next() async {
    if (_leaving) return;
    setState(() => _leaving = true);
    await GameLauncher(context).next(widget.session);
    if (mounted) setState(() => _leaving = false);
  }

  Future<void> _onMenu(_MenuAction action) => _held(() async {
    switch (action) {
      case _MenuAction.restart:
        final accepted = await confirmDialog(
          context,
          title: context.l10n.restartGame,
          message: context.l10n.restartGameMessage,
          accept: context.l10n.confirm,
        );
        if (accepted && mounted) _game.restart();
      case _MenuAction.fillNotes:
        _game.fillNotes();
      case _MenuAction.tutorial:
        await Navigator.of(
          context,
        ).push(appRoute<void>(const TutorialScreen(canPlay: false)));
    }
  });

  String get _title {
    final l = context.l10n;
    final slot = widget.session.slot;
    return switch (slot.mode) {
      GameMode.classic => l.difficulty(widget.session.puzzle.difficulty),
      GameMode.daily => l.dailyChallenge,
      GameMode.journey || GameMode.weekly => l.slotName(slot),
    };
  }

  @override
  Widget build(BuildContext context) {
    final still = reduceMotion(
      context,
      setting: _services.settings.value.reduceMotion,
    );
    return PopScope<Object?>(
      onPopInvokedWithResult: (didPop, _) {
        // Lưu ngay để trang chủ đọc được tiến độ mới nhất.
        if (didPop) unawaited(_game.save());
      },
      child: Scaffold(
        body: SafeArea(
          child: ListenableBuilder(
            listenable: _game,
            builder: (context, _) => _game.status == GameStatus.solved
                ? !_celebrated
                      ? Celebration(
                          givens: widget.session.puzzle.givens,
                          still: still,
                          onDone: () => unawaited(_afterCelebration()),
                        )
                      : ResultView(
                          controller: _game,
                          busy: _leaving,
                          showAd: !_adShown && !widget.guided,
                          nextLabel: GameLauncher(
                            context,
                          ).nextLabel(widget.session),
                          onReminder: _askReminder
                              ? (accepted) =>
                                    unawaited(_answerReminder(accepted))
                              : null,
                          onRemoveAds: _offerRemoveAds
                              ? () => unawaited(
                                  Navigator.of(
                                    context,
                                  ).push(appRoute<void>(const PremiumScreen())),
                                )
                              : null,
                          onDouble: _offerDouble
                              ? () => unawaited(_doubleGift())
                              : null,
                          onNext: () => unawaited(_next()),
                          onHome: _goHome,
                        )
                // Chữ trong vùng điều khiển được phóng tối đa 1,3 lần để bàn
                // chơi không bị ép nhỏ; nội dung khác theo cỡ chữ hệ thống.
                : MediaQuery.withClampedTextScaling(
                    maxScaleFactor: 1.3,
                    child: LayoutBuilder(
                      builder: (context, box) =>
                          box.maxWidth > box.maxHeight * 1.1
                          ? _landscape(box, still)
                          : _withCoach(_portrait(box, still)),
                    ),
                  ),
          ),
        ),
      ),
    );
  }

  /// Đặt thẻ hướng dẫn lên trên vùng tiêu đề và trạng thái.
  Widget _withCoach(Widget child) => _game.coach == null
      ? child
      : Stack(
          children: <Widget>[
            child,
            Positioned(
              top: Gap.xs,
              left: Gap.s,
              right: Gap.s,
              child: CoachCard(controller: _game),
            ),
          ],
        );

  static const double _topBar = 52;
  static const double _statusRow = 30;
  static const double _noticeRow = 34;
  static const double _dotsRow = 40;

  Widget _portrait(BoxConstraints box, bool still) {
    var keyHeight = box.maxHeight < 620 ? 50.0 : 60.0;
    final around =
        _topBar + _statusRow + _noticeRow + GameToolbar.height + Gap.s + Gap.m;
    final space = max(0.0, box.maxHeight - around - keyHeight);
    final side = min(min(box.maxWidth - Gap.l, space), 640.0);
    // Bàn chơi được chia chỗ trước. Phần thừa lần lượt dành cho hàng phím thứ
    // hai, chín chấm, rồi mới tới banner; không thứ gì làm bàn nhỏ lại.
    var spare = space - side - Gap.s;
    final twoRows = spare >= NumberPad.gap + 52 * 2 - keyHeight;
    if (twoRows) {
      spare += keyHeight - NumberPad.gap;
      keyHeight = ((spare - _dotsRow) / 2).clamp(52.0, 68.0);
      spare -= keyHeight * 2;
    }
    final showDots = spare >= _dotsRow;
    if (showDots) spare -= _dotsRow;
    return Column(
      children: <Widget>[
        // Tắt mặc định. Nằm ở mép trên cùng, có vạch ngăn với thanh trên.
        if (spare >= AdBanner.chromeOf(AdPlacement.bannerGame) + 50)
          AdBanner(placement: AdPlacement.bannerGame, maxHeight: spare),
        SizedBox(height: _topBar, child: _bar()),
        Expanded(
          child: Center(
            child: SizedBox(
              width: side,
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: <Widget>[
                  SizedBox(height: _statusRow, child: _status()),
                  if (showDots) SizedBox(height: _dotsRow, child: _dots()),
                  SizedBox.square(dimension: side, child: _board(still)),
                ],
              ),
            ),
          ),
        ),
        SizedBox(height: _noticeRow, child: _noticeText()),
        _controls(rows: twoRows ? 2 : 1, keyHeight: keyHeight),
        const SizedBox(height: Gap.m),
      ],
    );
  }

  Widget _landscape(BoxConstraints box, bool still) {
    final side = min(box.maxHeight - Gap.l, box.maxWidth * 0.58);
    final panel =
        _topBar + _statusRow + _noticeRow + GameToolbar.height + Gap.s;
    final keyHeight = ((box.maxHeight - panel - Gap.xxl) / 3).clamp(44.0, 64.0);
    return Row(
      children: <Widget>[
        const SizedBox(width: Gap.m),
        SizedBox.square(dimension: side, child: _board(still)),
        const SizedBox(width: Gap.m),
        Expanded(
          child: Center(
            child: SingleChildScrollView(
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 420),
                child: _withCoach(
                  Column(
                    mainAxisSize: MainAxisSize.min,
                    children: <Widget>[
                      SizedBox(height: _topBar, child: _bar()),
                      SizedBox(height: _statusRow, child: _status()),
                      SizedBox(height: _noticeRow, child: _noticeText()),
                      _controls(rows: 3, keyHeight: keyHeight),
                    ],
                  ),
                ),
              ),
            ),
          ),
        ),
        const SizedBox(width: Gap.m),
      ],
    );
  }

  /// Mỗi chấm đầy dần theo số lần chữ số đó đã được điền, kể cả điền sai, nên
  /// không để lộ đúng sai.
  Widget _dots() => Row(
    mainAxisAlignment: MainAxisAlignment.spaceBetween,
    children: <Widget>[
      for (var digit = 1; digit <= 9; digit++)
        NineDot(digit, size: 30, fill: 1 - _game.puzzle.remainingOf(digit) / 9),
    ],
  );

  Widget _bar() {
    final l = context.l10n;
    final paused = _game.isPaused;
    return Row(
      children: <Widget>[
        IconButton(
          tooltip: l.back,
          icon: const Icon(AppIcons.back),
          onPressed: () => Navigator.of(context).maybePop(),
        ),
        const SizedBox(width: 48),
        Expanded(
          // Tên dài thì thu nhỏ, không cắt chữ.
          child: FittedBox(
            fit: BoxFit.scaleDown,
            child: TitleText(_title, size: 19, maxLines: 1),
          ),
        ),
        IconButton(
          key: const Key('pause'),
          tooltip: paused ? l.resume : l.pause,
          icon: Icon(paused ? AppIcons.play : AppIcons.pause),
          onPressed: _game.togglePause,
        ),
        PopupMenuButton<_MenuAction>(
          tooltip: l.more,
          icon: const Icon(AppIcons.more),
          onSelected: (action) => unawaited(_onMenu(action)),
          itemBuilder: (context) => <PopupMenuEntry<_MenuAction>>[
            PopupMenuItem<_MenuAction>(
              value: _MenuAction.restart,
              child: Text(l.restartGame),
            ),
            PopupMenuItem<_MenuAction>(
              value: _MenuAction.fillNotes,
              enabled: !paused,
              child: Text(l.fillNotes),
            ),
            PopupMenuItem<_MenuAction>(
              value: _MenuAction.tutorial,
              child: Text(l.howToPlay),
            ),
          ],
        ),
      ],
    );
  }

  Widget _status() {
    final l = context.l10n;
    final palette = AppPalette.of(context);
    final settings = _services.settings.value;
    final style = TextStyle(
      fontSize: 14,
      fontWeight: FontWeight.w500,
      color: palette.textSecondary,
      fontFeatures: tabularFigures,
    );
    final session = widget.session;
    final showMistakes = _game.mistakeCheck == MistakeCheck.instant;
    return Row(
      children: <Widget>[
        Expanded(
          child: Text(
            !showMistakes
                ? ''
                : settings.mistakeLimit
                ? '${l.mistakes}: ${session.mistakes}/${session.lives}'
                : '${l.mistakes}: ${session.mistakes}',
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: style,
          ),
        ),
        if (settings.showTimer)
          // Mỗi giây chỉ nhãn này dựng lại.
          ValueListenableBuilder<Duration>(
            valueListenable: _game.clock,
            builder: (context, value, _) {
              final time = formatClock(value);
              return Text(
                time,
                semanticsLabel: '${l.time} $time',
                style: style,
              );
            },
          ),
      ],
    );
  }

  Widget _board(bool still) {
    if (!_game.isPaused) {
      // Giữ nguyên một widget để thao tác trên thanh công cụ không làm 81 ô
      // dựng lại; mỗi ô tự nghe thay đổi của riêng nó.
      if (_boardStill != still) {
        _boardStill = still;
        _boardView = SudokuBoard(controller: _game, still: still);
      }
      return _boardView!;
    }
    final l = context.l10n;
    final palette = AppPalette.of(context);
    // Khi tạm dừng, bàn không được dựng nên không thể xem trộm.
    return DecoratedBox(
      decoration: BoxDecoration(
        color: palette.surface,
        borderRadius: BorderRadius.circular(boardRadius),
        border: Border.all(color: palette.boardMajor, width: 2),
      ),
      child: Center(
        child: Padding(
          padding: const EdgeInsets.all(Gap.l),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: <Widget>[
              const Row(
                mainAxisSize: MainAxisSize.min,
                children: <Widget>[
                  NineDot(1, size: 40),
                  SizedBox(width: Gap.s),
                  NineDot(1, size: 40),
                ],
              ),
              const SizedBox(height: Gap.m),
              Text(l.paused, textAlign: TextAlign.center),
              const SizedBox(height: Gap.l),
              FilledButton(
                key: const Key('resume'),
                onPressed: _game.togglePause,
                child: Text(l.resume),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _noticeText() {
    final l = context.l10n;
    final digit = _game.lockedDigit;
    final text = switch (_game.notice) {
      GameNotice.selectCellFirst => l.selectCellFirst,
      GameNotice.givenCellLocked => l.givenCellLocked,
      GameNotice.boardHasErrors => l.boardHasErrors,
      GameNotice.saveFailed => l.errorSaveGame,
      null => digit == null ? '' : l.digitLocked(digit),
    };
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: Gap.l),
      child: Center(
        child: Semantics(
          liveRegion: true,
          child: Text(
            text,
            maxLines: 2,
            overflow: TextOverflow.ellipsis,
            textAlign: TextAlign.center,
            style: TextStyle(
              fontSize: 13,
              height: 1.15,
              color: AppPalette.of(context).textSecondary,
            ),
          ),
        ),
      ),
    );
  }

  Widget _controls({required int rows, required double keyHeight}) {
    final showHelp =
        !_helpRead && (_game.hint != null || _game.mistake != null);
    return Center(
      heightFactor: 1,
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: maxContentWidth),
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: Gap.s),
          child: Stack(
            children: <Widget>[
              Column(
                mainAxisSize: MainAxisSize.min,
                children: <Widget>[
                  GameToolbar(
                    controller: _game,
                    showErase: rows != 2,
                    hintsLeft: _services.isPremium ? 0 : _game.hintsReady,
                    onHint: () => unawaited(_openHint()),
                  ),
                  const SizedBox(height: Gap.s),
                  NumberPad(
                    controller: _game,
                    rows: rows,
                    keyHeight: keyHeight,
                  ),
                ],
              ),
              // Lời giải thích phủ lên vùng điều khiển, không che bàn chơi.
              if (showHelp) Positioned.fill(child: _helpCard()),
            ],
          ),
        ),
      ),
    );
  }

  Widget _helpCard() {
    final l = context.l10n;
    final palette = AppPalette.of(context);
    return Material(
      color: palette.surface,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(cardRadius),
        side: BorderSide(color: palette.primary, width: 1.5),
      ),
      clipBehavior: Clip.antiAlias,
      // Nút ở giữa bên phải: đặt ở đáy thì thông báo ngắn sẽ che mất.
      child: LayoutBuilder(
        builder: (context, box) => Row(
          children: <Widget>[
            Expanded(child: _helpText(l, box.maxHeight >= 150 ? 16 : 14)),
            Padding(
              padding: const EdgeInsets.only(right: Gap.m),
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 132),
                child: FilledButton(
                  key: const Key('help-close'),
                  style: FilledButton.styleFrom(
                    padding: const EdgeInsets.symmetric(horizontal: Gap.l),
                  ),
                  onPressed: () => setState(() => _helpRead = true),
                  // Không ngắt giữa chữ ở những ngôn ngữ có từ dài.
                  child: FittedBox(
                    fit: BoxFit.scaleDown,
                    child: Text(l.gotIt, maxLines: 1, softWrap: false),
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _helpText(AppLocalizations l, double size) {
    final hint = _game.hint;
    final mistake = _game.mistake;
    return ListView(
      primary: false,
      padding: const EdgeInsets.all(Gap.m),
      children: <Widget>[
        Semantics(
          liveRegion: true,
          child: Text.rich(
            TextSpan(
              style: TextStyle(fontSize: size, height: 1.35),
              children: <InlineSpan>[
                if (mistake != null) TextSpan(text: l.explainMistake(mistake)),
                if (hint != null)
                  for (final step in hint.steps) ...<InlineSpan>[
                    TextSpan(
                      text: '${l.technique(step.technique)}\n',
                      style: const TextStyle(fontWeight: FontWeight.w600),
                    ),
                    TextSpan(
                      text: step == hint.steps.last
                          ? l.explain(step)
                          : '${l.explain(step)}\n\n',
                    ),
                  ],
              ],
            ),
          ),
        ),
      ],
    );
  }
}
