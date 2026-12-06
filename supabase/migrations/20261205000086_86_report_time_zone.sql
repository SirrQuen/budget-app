-- =====================================================================
-- 86 -- report_time_zone(): the one write an account without access makes
--
-- Ruled 2026-12-05 (option A). A new account goes straight to
-- /billing/enroll, outside the app shell, so its browser zone was never
-- reported: settings.timezone stayed null (UTC) and every billing date --
-- the enrollment screen, the consent it records, "You're all set", the
-- billing emails -- was a UTC day. Seen on sorrel-dev: a trial ending at
-- 22:06 on December 19 in New York was shown, and agreed to, as
-- "December 20", and "cancel before December 20" was a promise the
-- charge on the evening of the 19th would break.
--
-- Even with the report mounted there, migration 85's guard refused it: a
-- needs_plan or ended account can't write to settings. This function is
-- the one exception, and only for the zone:
--
--   - SECURITY DEFINER, scoped to auth.uid(); writes settings.timezone
--     (and updated_at) on the caller's own row and nothing else.
--   - The name must be one Postgres knows (pg_timezone_names), the same
--     test apply_user_timezone() relies on, so the pre-request hook can
--     never be handed a zone it can't set (migration 42).
--   - Past refuse_write_without_access() through the GUC
--     sorrel.time_zone_report, for this statement only and only on
--     settings. The guard is otherwise unchanged.
--
-- The app's own report (components/TodayProvider via updateTimeZone())
-- uses it too, so there is one path for the zone, with or without access.
-- =====================================================================

create function public.report_time_zone(p_time_zone text)
returns text
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_uid uuid := auth.uid();
  v_tz  text;
begin
  if v_uid is null then
    raise exception 'report_time_zone: no authenticated user' using errcode = '42501';
  end if;
  if p_time_zone is null or char_length(p_time_zone) > 64
     or not exists (select 1 from pg_catalog.pg_timezone_names n where n.name = p_time_zone) then
    raise exception 'report_time_zone: unknown time zone' using errcode = '22023';
  end if;

  perform set_config('sorrel.time_zone_report', 'on', true);
  update public.settings s
     set timezone = p_time_zone, updated_at = now()
   where s.userid = v_uid
     and s.timezone is distinct from p_time_zone
  returning s.timezone into v_tz;
  perform set_config('sorrel.time_zone_report', '', true);

  return coalesce(v_tz, p_time_zone);
end
$$;

comment on function public.report_time_zone(text) is
  'Stores the browser''s IANA zone as the caller''s settings.timezone (nothing else), if Postgres knows the name. The one write allowed without billing access: every billing date is the user''s day (migration 86). Called by updateTimeZone() for everyone.';

revoke all on function public.report_time_zone(text) from public, anon, authenticated, service_role;
grant execute on function public.report_time_zone(text) to authenticated;


-- The guard, with the zone report let through. Unchanged otherwise
-- (migration 85).
create or replace function public.refuse_write_without_access()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
begin
  -- No signed-in user (the auth signup trigger, cron, the webhook): not
  -- a person acting, nothing to check. delete_user_data(): the one way
  -- past, for deletion only. report_time_zone(): the zone, on settings.
  if auth.uid() is null
     or coalesce(current_setting('sorrel.deleting_account', true), '') = 'on'
     or (tg_table_name = 'settings'
         and coalesce(current_setting('sorrel.time_zone_report', true), '') = 'on') then
    return null;
  end if;
  if public.billing_access_state(auth.uid(), now()) not in ('beta', 'subscribed', 'launch_window') then
    raise exception 'no_access: this account has no active subscription'
      using errcode = '42501';
  end if;
  return null;
end
$$;

comment on function public.refuse_write_without_access() is
  'Statement-level BEFORE trigger on every user-data table: refuses any write by a signed-in user whose billing_access_state() is not beta, subscribed or launch_window (42501 no_access), through PostgREST or any SECURITY DEFINER function. Skipped with no user (signup trigger, cron, webhook), inside delete_user_data(), and for report_time_zone()''s write to settings (migrations 85, 86).';

revoke all on function public.refuse_write_without_access() from public, anon, authenticated, service_role;
