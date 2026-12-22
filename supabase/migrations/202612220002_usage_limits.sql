begin;
create table if not exists public.user_usage_limits(user_id uuid primary key references auth.users(id) on delete cascade,daily_limit bigint not null default 100,updated_at timestamptz not null default now());
alter table public.user_usage_limits enable row level security;
revoke all on public.user_usage_limits from anon,authenticated;
drop policy if exists user_usage_self_read on public.user_usage_limits;
create policy user_usage_self_read on public.user_usage_limits for select to authenticated using(user_id=auth.uid() and public.current_user_active());
grant select on public.user_usage_limits to authenticated;
create or replace function public.claim_gemini_request() returns table(allowed boolean,reason text) language plpgsql security definer set search_path=public,pg_temp as $$
declare uid uuid:=auth.uid(); app_limit bigint; user_limit bigint; app_used bigint; user_used bigint; today date:=current_date;
begin
 if uid is null or not public.current_user_active() then return query select false,'unauthorized';return;end if;
 perform pg_advisory_xact_lock(hashtext('lumen_global_usage')::bigint);
 select daily_limit into app_limit from public.usage_limits where scope='application';
 if app_limit is null then app_limit:=1000;end if;
 select coalesce((select daily_limit from public.user_usage_limits where user_id=uid),100) into user_limit;
 select count(*) into app_used from public.usage_events where created_at>=today;
 select count(*) into user_used from public.usage_events where user_id=uid and created_at>=today;
 if app_used>=app_limit then return query select false,'application_limit';return;end if;
 if user_used>=user_limit then return query select false,'user_limit';return;end if;
 insert into public.usage_events(user_id,tokens) values(uid,0);
 return query select true,'';
end$$;
revoke all on function public.claim_gemini_request() from public,anon;
grant execute on function public.claim_gemini_request() to authenticated;
commit;
