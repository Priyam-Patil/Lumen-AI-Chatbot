begin;

-- The secret key uses service_role. Table grants are checked before RLS,
-- including for roles that bypass RLS. Keep this role limited to admin data.
grant select, update on public.profiles to service_role;
grant select, insert, update on public.usage_limits, public.user_usage_limits to service_role;
grant select on public.usage_events to service_role;

commit;
