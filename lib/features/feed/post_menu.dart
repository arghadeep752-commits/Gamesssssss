import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/theme/naro_colors.dart';
import '../../core/theme/naro_text.dart';
import '../../core/theme/tokens.dart';
import '../../ui/glass.dart';
import '../../ui/social_widgets.dart';
import '../social/data/models.dart';
import '../social/data/social_repository.dart';
import 'edit_caption_screen.dart';

/// A glass bottom sheet with a list of text actions.
Future<T?> showActionSheet<T>(BuildContext context, {String? title, required List<(String, T, bool)> actions}) {
  return showNaroSheet<T>(
    context,
    title: title,
    builder: (sheet) {
      final t = NaroText.of(sheet);
      final c = sheet.naro;
      return SafeArea(
        top: false,
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              for (final (label, value, destructive) in actions)
                InkWell(
                  onTap: () => Navigator.of(sheet).pop(value),
                  splashFactory: NoSplash.splashFactory,
                  child: Container(
                    height: Sizes.field,
                    padding: const EdgeInsets.symmetric(horizontal: Space.page),
                    alignment: Alignment.centerLeft,
                    child: Text(label, style: t.body.copyWith(color: destructive ? c.error : c.textPrimary)),
                  ),
                ),
              const SizedBox(height: Space.x2),
            ],
          ),
        ),
      );
    },
  );
}

/// A yes/no question before something that can't be undone.
Future<bool> confirm(BuildContext context, {required String title, required String message, required String action}) async {
  final c = context.naro;
  final t = NaroText.of(context);
  final result = await showDialog<bool>(
    context: context,
    builder: (dialog) => AlertDialog(
      title: Text(title, style: t.heading),
      content: Text(message, style: t.bodySecondary),
      actions: [
        TextButton(onPressed: () => Navigator.of(dialog).pop(false), child: Text('Cancel', style: t.link.copyWith(color: c.textSecondary))),
        TextButton(onPressed: () => Navigator.of(dialog).pop(true), child: Text(action, style: t.link.copyWith(color: c.error))),
      ],
    ),
  );
  return result ?? false;
}

const reportReasons = [
  ('Spam', 'spam'),
  ('Harassment or bullying', 'harassment'),
  ('Hate speech', 'hate'),
  ('Violence or threats', 'violence'),
  ('Nudity or sexual content', 'nudity'),
  ('Self-harm', 'self_harm'),
  ('False information', 'false_information'),
  ('Uses my work without permission', 'intellectual_property'),
  ('Something else', 'other'),
];

Future<void> reportFlow(BuildContext context, WidgetRef ref, {required String targetType, required String targetId}) async {
  final reason = await showActionSheet<String>(
    context,
    title: 'Why are you reporting this?',
    actions: [for (final (label, value) in reportReasons) (label, value, false)],
  );
  if (reason == null || !context.mounted) return;
  try {
    await ref.read(socialRepositoryProvider).report(targetType: targetType, targetId: targetId, reason: reason);
    if (context.mounted) showNaroMessage(context, 'Thanks. Reports are private, and we review every one.');
  } on SocialFailure catch (failure) {
    if (context.mounted) showNaroMessage(context, failure.message);
  }
}

enum _PostAction { profile, edit, delete, report, hide }

/// The "more" menu on a post.
Future<void> showPostMenu(
  BuildContext context,
  WidgetRef ref,
  Post post, {
  ValueChanged<String>? onRemoved,
  ValueChanged<Post>? onChanged,
}) async {
  final repo = ref.read(socialRepositoryProvider);
  final mine = post.author.id == repo.currentUserId;
  final action = await showActionSheet<_PostAction>(
    context,
    actions: [
      if (!mine) ('View @${post.author.username}', _PostAction.profile, false),
      if (!mine) ('Not interested', _PostAction.hide, false),
      if (!mine) ('Report', _PostAction.report, true),
      if (mine) ('Edit caption', _PostAction.edit, false),
      if (mine) ('Delete', _PostAction.delete, true),
    ],
  );
  if (action == null || !context.mounted) return;
  switch (action) {
    case _PostAction.profile:
      context.push('/u/${post.author.username}');
    case _PostAction.edit:
      final updated = await Navigator.of(context).push<Post>(
        MaterialPageRoute(builder: (_) => EditCaptionScreen(post: post)),
      );
      if (updated != null) {
        onChanged?.call(updated);
        if (context.mounted) showNaroMessage(context, 'Caption saved');
      }
    case _PostAction.report:
      await reportFlow(context, ref, targetType: 'post', targetId: post.id);
    case _PostAction.hide:
      try {
        await repo.hidePost(post.id);
        onRemoved?.call(post.id);
        if (context.mounted) showNaroMessage(context, "You won't see this post again");
      } on SocialFailure catch (failure) {
        if (context.mounted) showNaroMessage(context, failure.message);
      }
    case _PostAction.delete:
      final yes = await confirm(
        context,
        title: post.kind == PostKind.nano ? 'Delete this Nano?' : 'Delete this post?',
        message: "It'll be removed from your profile and everyone's feeds",
        action: 'Delete',
      );
      if (!yes || !context.mounted) return;
      try {
        await repo.deletePost(post.id);
        onRemoved?.call(post.id);
        ref.read(contentVersionProvider.notifier).state++;
        if (context.mounted) showNaroMessage(context, 'Deleted');
      } on SocialFailure catch (failure) {
        if (context.mounted) showNaroMessage(context, failure.message);
      }
  }
}
