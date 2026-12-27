-- When a phone changes its network, its old connection can stay open on the relay for a while.
-- Commands must go to the newest connection only, and those that were lost on the way go out again.
-- The app ignores a command that it already has.
alter table taar.phones add column if not exists stream uuid;

drop function if exists taar.hello(text);
create or replace function taar.hello(p_link text, p_stream uuid) returns boolean
language plpgsql
set search_path = ''
as $$
begin
  delete from taar.calls where created_at < now() - interval '10 minutes';
  delete from taar.phones where seen_at < now() - interval '90 days';
  update taar.phones set seen_at = now(), stream = p_stream where link = p_link;
  if found then
    update taar.calls set taken_at = null where link = p_link and taken_at is not null and response is null;
    return true;
  end if;
  -- At most 50 phones: when the relay is full, the phone that was away the longest makes room, if
  -- it was away for more than a day.
  if (select count(*) from taar.phones) >= 50 then
    delete from taar.phones where link = (
      select link from taar.phones where seen_at < now() - interval '1 day' order by seen_at limit 1
    );
    if not found then
      return false;
    end if;
  end if;
  insert into taar.phones (link, stream) values (p_link, p_stream)
    on conflict (link) do update set seen_at = now(), stream = excluded.stream;
  return true;
end;
$$;
revoke all on function taar.hello(text, uuid) from public, anon, authenticated;
