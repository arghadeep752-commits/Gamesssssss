import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../core/theme/effects.dart';
import '../core/theme/naro_colors.dart';
import '../core/theme/naro_text.dart';
import '../core/theme/tokens.dart';
import '../features/social/data/models.dart';
import 'naro_button.dart';
import 'naro_icon.dart';
import 'time_ring.dart';

/// A network photo that fades in over a plain surface and keeps memory low
/// by decoding at the size it's shown.
class NetPhoto extends StatelessWidget {
  const NetPhoto({super.key, required this.url, this.fit = BoxFit.cover, this.decodeWidth, this.semanticLabel});

  final String? url;
  final BoxFit fit;

  /// Logical width the image is drawn at; decoded at that width times the pixel ratio.
  final double? decodeWidth;
  final String? semanticLabel;

  @override
  Widget build(BuildContext context) {
    final c = context.naro;
    final placeholder = ColoredBox(color: c.surface);
    final link = url;
    if (link == null) return placeholder;
    final ratio = MediaQuery.devicePixelRatioOf(context).clamp(1.0, 3.0);
    final image = CachedNetworkImage(
      imageUrl: link,
      fit: fit,
      memCacheWidth: decodeWidth == null ? null : (decodeWidth! * ratio).round(),
      fadeInDuration: Motion.quick,
      fadeOutDuration: Duration.zero,
      placeholder: (context, url) => placeholder,
      errorWidget: (context, url, error) => placeholder,
    );
    if (semanticLabel == null || semanticLabel!.isEmpty) return ExcludeSemantics(child: image);
    return Semantics(image: true, label: semanticLabel, child: image);
  }
}

/// A round profile picture, or the first letter of the name.
class Avatar extends StatelessWidget {
  const Avatar({super.key, required this.profile, this.size = 32});

  final ProfileCard? profile;
  final double size;

  @override
  Widget build(BuildContext context) {
    final c = context.naro;
    final t = NaroText.of(context);
    final card = profile;
    final initial = card == null || card.displayName.isEmpty ? '' : card.displayName.characters.first.toUpperCase();
    return Container(
      width: size,
      height: size,
      clipBehavior: Clip.antiAlias,
      decoration: BoxDecoration(color: c.surface, shape: BoxShape.circle, border: Border.all(color: c.hairline, width: 0.5)),
      alignment: Alignment.center,
      child: card?.avatarUrl != null
          ? SizedBox.expand(child: NetPhoto(url: card!.avatarUrl, decodeWidth: size))
          : Text(initial, style: t.label.copyWith(fontSize: size * 0.4, height: 1)),
    );
  }
}

/// An avatar inside NARO's 24-hour ring. The ring shows how much of the
/// newest story's day is left; seen stories show a faint full ring.
class StoryAvatar extends StatelessWidget {
  const StoryAvatar({
    super.key,
    required this.profile,
    this.size = 64,
    this.remaining = 0,
    this.seen = false,
    this.showAdd = false,
  });

  final ProfileCard? profile;
  final double size;
  final double remaining;
  final bool seen;
  final bool showAdd;

  @override
  Widget build(BuildContext context) {
    final c = context.naro;
    final ring = size * 0.05;
    return SizedBox.square(
      dimension: size,
      child: Stack(
        alignment: Alignment.center,
        children: [
          if (remaining > 0)
            // The ring draws itself in from twelve o'clock the first time.
            TweenAnimationBuilder<double>(
              tween: Tween<double>(begin: NaroEffects.of(context) ? 0.0 : (seen ? 1.0 : remaining), end: seen ? 1.0 : remaining),
              duration: const Duration(milliseconds: 700),
              curve: Motion.ease,
              builder: (context, value, _) => TimeRing(
                remaining: value,
                color: seen ? c.hairline : c.textPrimary,
                trackColor: seen ? null : c.hairline,
                size: size,
                strokeWidth: seen ? 1.5 : ring.clamp(2.0, 3.5).toDouble(),
              ),
            ),
          Avatar(profile: profile, size: size - ring * 2 - 6),
          if (showAdd)
            Positioned(
              right: 0,
              bottom: 0,
              child: Container(
                width: size * 0.34,
                height: size * 0.34,
                decoration: BoxDecoration(color: c.ink, shape: BoxShape.circle, border: Border.all(color: c.background, width: 2)),
                alignment: Alignment.center,
                child: NaroIcon(NaroGlyph.plus, color: c.onInk, size: size * 0.2, weight: 2),
              ),
            ),
        ],
      ),
    );
  }
}

/// A square icon button with a 44dp touch target.
class IconTap extends StatelessWidget {
  const IconTap({
    super.key,
    required this.glyph,
    required this.label,
    required this.onTap,
    this.color,
    this.size = 24,
    this.badge = false,
    this.weight = 1.5,
  });

  final NaroGlyph glyph;
  final String label;
  final VoidCallback? onTap;
  final Color? color;
  final double size;
  final bool badge;
  final double weight;

  @override
  Widget build(BuildContext context) {
    final c = context.naro;
    return Semantics(
      button: true,
      label: label,
      excludeSemantics: true,
      onTap: onTap,
      child: InkResponse(
        onTap: onTap,
        radius: 22,
        splashFactory: NoSplash.splashFactory,
        child: SizedBox.square(
          dimension: 44,
          child: Stack(
            alignment: Alignment.center,
            children: [
              NaroIcon(glyph, color: color ?? c.textPrimary, size: size, weight: weight),
              if (badge)
                Positioned(
                  top: 9,
                  right: 9,
                  child: Container(
                    width: 8,
                    height: 8,
                    decoration: BoxDecoration(color: c.error, shape: BoxShape.circle, border: Border.all(color: c.background, width: 1.5)),
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Centered message for empty lists and errors, with an optional action.
class EmptyState extends StatelessWidget {
  const EmptyState({
    super.key,
    required this.title,
    required this.message,
    this.glyph,
    this.actionLabel,
    this.onAction,
  });

  final String title;
  final String message;
  final NaroGlyph? glyph;
  final String? actionLabel;
  final VoidCallback? onAction;

  @override
  Widget build(BuildContext context) {
    final c = context.naro;
    final t = NaroText.of(context);
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: Space.x10, vertical: Space.x12),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (glyph != null) ...[
            Container(
              width: 64,
              height: 64,
              decoration: BoxDecoration(shape: BoxShape.circle, border: Border.all(color: c.textPrimary, width: 1.5)),
              alignment: Alignment.center,
              child: NaroIcon(glyph!, color: c.textPrimary, size: 28),
            ),
            const SizedBox(height: Space.x5),
          ],
          Text(title, style: t.heading, textAlign: TextAlign.center),
          const SizedBox(height: Space.x2),
          Text(message, style: t.bodySecondary, textAlign: TextAlign.center),
          if (actionLabel != null) ...[
            const SizedBox(height: Space.x4),
            NaroLink(label: actionLabel!, onPressed: onAction),
          ],
        ],
      ),
    );
  }
}

/// Plain shapes in the layout's place while it loads. No shimmer.
class SkeletonBox extends StatelessWidget {
  const SkeletonBox({super.key, this.width, this.height, this.radius = 4, this.circle = false});

  final double? width;
  final double? height;
  final double radius;
  final bool circle;

  @override
  Widget build(BuildContext context) {
    final c = context.naro;
    return Container(
      width: width,
      height: height,
      decoration: BoxDecoration(
        color: c.surface,
        shape: circle ? BoxShape.circle : BoxShape.rectangle,
        borderRadius: circle ? null : BorderRadius.circular(radius),
      ),
    );
  }
}

/// A short message that slides up from the bottom.
void showNaroMessage(BuildContext context, String message) {
  final c = context.naro;
  final t = NaroText.of(context);
  ScaffoldMessenger.of(context)
    ..hideCurrentSnackBar()
    ..showSnackBar(SnackBar(
      content: Text(message, style: t.body.copyWith(color: c.onInk)),
      backgroundColor: c.ink,
      behavior: SnackBarBehavior.floating,
      elevation: 0,
      margin: const EdgeInsets.fromLTRB(Space.page, 0, Space.page, Space.x4),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(Radii.control)),
      duration: const Duration(seconds: 3),
    ));
}

/// Follow / Following / Requested, as a small button.
class FollowButton extends StatelessWidget {
  const FollowButton({super.key, required this.state, required this.onPressed, this.busy = false, this.expand = false});

  final FollowState state;
  final VoidCallback? onPressed;
  final bool busy;
  final bool expand;

  @override
  Widget build(BuildContext context) {
    final c = context.naro;
    final t = NaroText.of(context);
    final primary = state == FollowState.none;
    final label = switch (state) {
      FollowState.none => 'Follow',
      FollowState.pending => 'Requested',
      FollowState.accepted => 'Following',
    };
    final button = AnimatedContainer(
      duration: Motion.quick,
      curve: Motion.ease,
      decoration: BoxDecoration(
        color: primary ? c.ink : c.surface,
        borderRadius: BorderRadius.circular(8),
        border: Border.all(color: primary ? c.ink : c.hairline),
      ),
      child: InkWell(
        onTap: busy || onPressed == null
            ? null
            : () {
                HapticFeedback.lightImpact();
                onPressed!();
              },
        borderRadius: BorderRadius.circular(8),
        splashFactory: NoSplash.splashFactory,
        child: Container(
          height: 34,
          padding: const EdgeInsets.symmetric(horizontal: Space.x4),
          alignment: Alignment.center,
          child: busy
              ? SizedBox.square(
                  dimension: 14,
                  child: CircularProgressIndicator(strokeWidth: 1.5, color: primary ? c.onInk : c.textPrimary),
                )
              : Text(label, style: t.label.copyWith(fontSize: 14, color: primary ? c.onInk : c.textPrimary)),
        ),
      ),
    );
    return Semantics(button: true, label: label, child: expand ? SizedBox(width: double.infinity, child: button) : button);
  }
}

/// A list row for a person: avatar, username, name, and a trailing widget.
class PersonRow extends StatelessWidget {
  const PersonRow({super.key, required this.profile, this.trailing, this.onTap, this.subtitle});

  final ProfileCard profile;
  final Widget? trailing;
  final VoidCallback? onTap;
  final String? subtitle;

  @override
  Widget build(BuildContext context) {
    final t = NaroText.of(context);
    return InkWell(
      onTap: onTap,
      splashFactory: NoSplash.splashFactory,
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: Space.page, vertical: Space.x2),
        child: Row(
          children: [
            Avatar(profile: profile, size: 44),
            const SizedBox(width: Space.x3),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Flexible(child: Text(profile.username, style: t.bodyStrong, maxLines: 1, overflow: TextOverflow.ellipsis)),
                      if (profile.isPrivate) ...[
                        const SizedBox(width: Space.x1),
                        NaroIcon(NaroGlyph.lock, color: context.naro.textMuted, size: 14),
                      ],
                    ],
                  ),
                  Text(
                    subtitle ?? profile.fullName,
                    style: t.caption,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                  ),
                ],
              ),
            ),
            if (trailing != null) ...[const SizedBox(width: Space.x3), trailing!],
          ],
        ),
      ),
    );
  }
}

/// A compact button for list rows: Confirm, Delete, Remove, Unblock.
class SmallButton extends StatelessWidget {
  const SmallButton({super.key, required this.label, required this.onPressed, this.primary = false, this.busy = false});

  final String label;
  final VoidCallback? onPressed;
  final bool primary;
  final bool busy;

  @override
  Widget build(BuildContext context) {
    final c = context.naro;
    final t = NaroText.of(context);
    final foreground = primary ? c.onInk : c.textPrimary;
    return Semantics(
      button: true,
      label: label,
      excludeSemantics: true,
      child: Material(
        color: primary ? c.ink : c.surface,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(8),
          side: primary ? BorderSide.none : BorderSide(color: c.hairline),
        ),
        child: InkWell(
          onTap: busy ? null : onPressed,
          borderRadius: BorderRadius.circular(8),
          splashFactory: NoSplash.splashFactory,
          child: Container(
            height: 34,
            padding: const EdgeInsets.symmetric(horizontal: Space.x4),
            alignment: Alignment.center,
            child: busy
                ? SizedBox.square(dimension: 14, child: CircularProgressIndicator(strokeWidth: 1.5, color: foreground))
                : Text(label, style: t.label.copyWith(fontSize: 14, color: foreground)),
          ),
        ),
      ),
    );
  }
}


/// An icon button that pops when it turns on, like a like or a save, with a
/// small tap of the phone's motor.
class ToggleIconTap extends StatefulWidget {
  const ToggleIconTap({
    super.key,
    required this.on,
    required this.onGlyph,
    required this.offGlyph,
    required this.onLabel,
    required this.offLabel,
    required this.onTap,
    this.color,
    this.size = 24,
  });

  final bool on;
  final NaroGlyph onGlyph;
  final NaroGlyph offGlyph;

  /// Read out when [on] is true, so it names what tapping does next.
  final String onLabel;
  final String offLabel;
  final VoidCallback onTap;
  final Color? color;
  final double size;

  @override
  State<ToggleIconTap> createState() => _ToggleIconTapState();
}

class _ToggleIconTapState extends State<ToggleIconTap> with SingleTickerProviderStateMixin {
  late final AnimationController _pop = AnimationController(vsync: this, duration: const Duration(milliseconds: 300));
  late final Animation<double> _scale = TweenSequence<double>([
    TweenSequenceItem(tween: Tween(begin: 1, end: 1.24), weight: 40),
    TweenSequenceItem(tween: Tween(begin: 1.24, end: 1), weight: 60),
  ]).animate(CurvedAnimation(parent: _pop, curve: Motion.ease));

  @override
  void didUpdateWidget(ToggleIconTap old) {
    super.didUpdateWidget(old);
    if (widget.on && !old.on && NaroEffects.of(context)) _pop.forward(from: 0);
  }

  @override
  void dispose() {
    _pop.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return ScaleTransition(
      scale: _scale,
      child: IconTap(
        glyph: widget.on ? widget.onGlyph : widget.offGlyph,
        label: widget.on ? widget.onLabel : widget.offLabel,
        color: widget.color,
        size: widget.size,
        onTap: () {
          HapticFeedback.lightImpact();
          widget.onTap();
        },
      ),
    );
  }
}
