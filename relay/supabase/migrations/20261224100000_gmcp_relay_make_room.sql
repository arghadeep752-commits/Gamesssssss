-- When the relay is full, make room by forgetting the phone that was away the longest.
create or replace function gmcp.hello(p_link text) returns boolean
language plpgsql
set search_path = ''
as $$
begin
  delete from gmcp.calls where created_at < now() - interval '10 minutes';
  delete from gmcp.phones where seen_at < now() - interval '90 days';
  update gmcp.phones set seen_at = now() where link = p_link;
  if found then
    return true;
  end if;
  if (select count(*) from gmcp.phones) >= 50 then
    delete from gmcp.phones where link = (
      select link from gmcp.phones where seen_at < now() - interval '1 day' order by seen_at limit 1
    );
    if not found then
      return false;
    end if;
  end if;
  insert into gmcp.phones (link) values (p_link) on conflict (link) do update set seen_at = now();
  return true;
end;
$$;
revoke all on function gmcp.hello(text) from public, anon, authenticated;
