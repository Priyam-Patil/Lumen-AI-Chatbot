-- Read-only verification. Returns each required relation, RLS status, grants and named policies.
with required(name) as (values ('profiles'),('conversations'),('messages'),('bookmarks'),('user_settings'),('usage_limits'),('usage_events'))
select r.name, c.oid is not null as table_exists, coalesce(c.relrowsecurity,false) as rls_enabled,
       coalesce((select string_agg(distinct privilege_type, ', ' order by privilege_type) from information_schema.role_table_grants g where g.table_schema='public' and g.table_name=r.name and g.grantee='authenticated'),'') as authenticated_grants,
       coalesce((select string_agg(p.policyname||' ['||p.cmd||']', ', ' order by p.policyname) from pg_policies p where p.schemaname='public' and p.tablename=r.name),'') as policies
from required r left join pg_class c on c.relnamespace='public'::regnamespace and c.relname=r.name
order by r.name;
select to_regprocedure('public.handle_new_user()') is not null as signup_trigger_function_exists,
       exists(select 1 from pg_trigger where tgname='on_auth_user_created' and not tgisinternal) as signup_trigger_exists,
       to_regprocedure('public.current_user_active()') is not null as active_user_function_exists;
