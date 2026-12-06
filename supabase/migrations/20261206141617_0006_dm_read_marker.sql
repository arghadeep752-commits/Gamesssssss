-- New conversations start "unread" for both people, so the first message
-- always counts as new, even when it is sent in the same instant.
alter table public.conversation_members alter column last_read_at set default 'epoch'::timestamptz;
update public.conversation_members cm set last_read_at = 'epoch'::timestamptz
where not exists (
  select 1 from public.messages m where m.conversation_id = cm.conversation_id and m.sender_id = cm.user_id
);
