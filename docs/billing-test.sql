-- =====================================================================
-- Billing test (migration 85, docs/Payments.md sections 5-7 and 11)
--
--   npx supabase db query --remote=tztbebdzlezlhvsbylsf -f docs/billing-test.sql
--
-- It writes, then rolls back, so it isn't --read-only and the CLI asks
-- for confirmation: Matt runs it. Self-cleaning: throwaway users, one
-- transaction, ROLLBACK. Cleanup check (must be 0):
--   select count(*) from auth.users where email like 'bill-test-%@example.invalid';
--
-- The database half of billing: what the webhook's functions store, the
-- access rule, the guard on writes, and the daily job. Stripe itself --
-- test clocks, stripe listen, Checkout -- is verified in the browser
-- (docs/Payments.md, "Build A verification"); this script stands in for
-- the clock with billing_daily_run(p_now).
--
-- billing_launch.live_at is set to yesterday inside the transaction and
-- rolls back with everything else. Test users' settings.timezone is
-- null, so their zone is UTC; the session is pinned to UTC to match.
-- The daily job walks every profile on the project; only the test
-- users' rows are checked, and everything it does to others rolls back.
--
--   1  The access rule: beta, launch window, needs a plan, subscribed,
--      ended; past_due keeps access
--   2  The webhook's writes: idempotent events, stale events ignored,
--      the customer linked from a subscription event (migration 87),
--      emails queued once, a duplicate live subscription refused and
--      reported, an unknown user
--   3  Cancel at period end, and undo: access throughout, one email
--   4  An ended account: no write through PostgREST or a definer
--      function; reads, its time zone (migration 86) and
--      delete_own_account() still work
--   5  Launch-window reminders at 14 and 3 days, once each
--   6  The 12-month job: emails at 30 and 7 days, once each; no deletion
--      until the 7-day email was delivered 7 days earlier (a logged one
--      doesn't count); deletion on the day through delete_user_data();
--      none after resubscribing
--   7  Before launch the job does nothing
--
-- The last row is the SUMMARY: ALL PASS only when every row is true and
-- all 60 checks are present (CLAUDE.md). No summary row is not a pass.
-- =====================================================================

begin;

set local timezone = 'UTC';

create temp table bill_results (
  seq      serial primary key,
  check_   text not null,
  expected text not null,
  actual   text not null,
  pass     boolean not null
);

create function pg_temp.rec(p_check text, p_expected text, p_actual text) returns void
language sql as $$
  insert into bill_results (check_, expected, actual, pass)
  values (p_check, p_expected, coalesce(p_actual, '<null>'), coalesce(p_expected = p_actual, false))
$$;

create function pg_temp.become(p_user uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end
$$;

create function pg_temp.unbecome() returns void language plpgsql as $$
begin
  execute 'set local role none';
  perform set_config('request.jwt.claims', '', true);
end
$$;

-- A throwaway user whose account was created p_days_ago days ago.
create function pg_temp.mk_user(p_tag text, p_days_ago int) returns uuid language plpgsql as $$
declare v uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email,
                          raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values (v, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          'bill-test-' || p_tag || '@example.invalid', '{}'::jsonb,
          jsonb_build_object('first_name', 'Bill', 'last_name', p_tag),
          now() - make_interval(days => p_days_ago), now());
  return v;
end
$$;

-- A statement as a user: 'ok' or the SQLSTATE.
create function pg_temp.try_as(p_user uuid, p_sql text) returns text language plpgsql as $$
declare v text := 'ok';
begin
  perform pg_temp.become(p_user);
  begin
    execute p_sql;
  exception when others then
    v := sqlstate;
  end;
  perform pg_temp.unbecome();
  return v;
end
$$;

-- A scalar query as a user, as text.
create function pg_temp.ask_as(p_user uuid, p_sql text) returns text language plpgsql as $$
declare v text;
begin
  perform pg_temp.become(p_user);
  execute p_sql into v;
  perform pg_temp.unbecome();
  return v;
end
$$;

-- The webhook's sync, with the arguments that vary.
create function pg_temp.sync(p_user uuid, p_sub text, p_status text, p_at timestamptz,
                             p_cancel boolean default false, p_ended timestamptz default null)
returns text language sql as $$
  select public.billing_sync_subscription(
    p_user, 'cus_' || substr(p_sub, 5), p_sub, p_status, 'monthly', 6.99,
    null, now() + interval '30 days', p_cancel, null,
    case when p_status = 'canceled' then p_ended end, p_ended, p_at)
$$;

create function pg_temp.emails(p_user uuid, p_kind text) returns text language sql as $$
  select count(*)::text from public.billing_emails where userid is not distinct from p_user and kind = p_kind
$$;

create function pg_temp.has_profile(p_user uuid) returns text language sql as $$
  select (exists (select 1 from public.profiles where id = p_user))::text
$$;

-- Noon UTC on a calendar day: the daily job's clock.
create function pg_temp.at(p_day date) returns timestamptz language sql as $$
  select (p_day + time '12:00') at time zone 'UTC'
$$;

update public.billing_launch set live_at = now() - interval '1 day' where id;


-- ---------------------------------------------------------------------
-- 1. The access rule
-- ---------------------------------------------------------------------
do $$
declare
  u_old uuid := pg_temp.mk_user('old', 10);
  u_new uuid := pg_temp.mk_user('new', 0);
  u_sub uuid := pg_temp.mk_user('sub', 0);
  v_live timestamptz;
begin
  select live_at into v_live from public.billing_launch where id;

  update public.billing_launch set live_at = null where id;
  perform pg_temp.rec('1 before launch: beta', 'beta', public.billing_access_state(u_new, now()));
  perform pg_temp.rec('1 before launch: has_access()', 'true',
    pg_temp.ask_as(u_new, 'select public.has_access()::text'));
  update public.billing_launch set live_at = v_live where id;

  perform pg_temp.rec('1 an account older than launch: launch window', 'launch_window',
    public.billing_access_state(u_old, now()));
  perform pg_temp.rec('1 the window closes 30 days after launch', 'ended',
    public.billing_access_state(u_old, v_live + interval '30 days'));
  perform pg_temp.rec('1 a new account with no plan: needs_plan', 'needs_plan',
    public.billing_access_state(u_new, now()));
  perform pg_temp.rec('1 needs_plan has no access', 'false',
    pg_temp.ask_as(u_new, 'select public.has_access()::text'));

  perform pg_temp.rec('1 sync a trialing subscription', 'synced',
    pg_temp.sync(u_sub, 'sub_bt1', 'trialing', now()));
  perform pg_temp.rec('1 trialing: subscribed', 'subscribed', public.billing_access_state(u_sub, now()));
  perform pg_temp.sync(u_sub, 'sub_bt1', 'past_due', now() + interval '1 second');
  perform pg_temp.rec('1 past_due (retries running): still subscribed', 'subscribed',
    public.billing_access_state(u_sub, now()));
  perform pg_temp.sync(u_sub, 'sub_bt1', 'canceled', now() + interval '2 seconds', false, now());
  perform pg_temp.rec('1 retries exhausted, canceled: ended', 'ended', public.billing_access_state(u_sub, now()));
  perform pg_temp.rec('1 billing_status() as the user says ended', 'ended',
    pg_temp.ask_as(u_sub, 'select state from public.billing_status()'));
end
$$;


-- ---------------------------------------------------------------------
-- 2. The webhook's writes
-- ---------------------------------------------------------------------
do $$
declare
  u uuid := pg_temp.mk_user('hook', 0);
begin
  perform pg_temp.rec('2 a new event', 'new', public.billing_begin_event('evt_bt1', 'test', now()));
  perform pg_temp.rec('2 the same event, unfinished: retry', 'retry', public.billing_begin_event('evt_bt1', 'test', now()));
  perform public.billing_finish_event('evt_bt1', 'ok');
  perform pg_temp.rec('2 the same event, finished: done (no double effect)', 'done',
    public.billing_begin_event('evt_bt1', 'test', now()));

  perform pg_temp.rec('2 link the customer', 'linked', public.billing_link_customer(u, 'cus_bt2'));
  perform pg_temp.rec('2 a customer for no account', 'no_user', public.billing_link_customer(gen_random_uuid(), 'cus_x'));

  perform pg_temp.sync(u, 'sub_bt2', 'active', now());
  perform pg_temp.sync(u, 'sub_bt2', 'active', now() + interval '1 second');
  perform pg_temp.rec('2 the enrollment email, once across repeats', '1', pg_temp.emails(u, 'enrolled'));

  perform pg_temp.rec('2 an older event than the last applied is ignored', 'stale',
    pg_temp.sync(u, 'sub_bt2', 'canceled', now() - interval '1 minute', false, now()));
  perform pg_temp.rec('2 ... and the subscription is unchanged', 'active',
    (select status from public.subscriptions where stripe_subscription_id = 'sub_bt2'));

  perform pg_temp.rec('2 a second live subscription is refused', 'duplicate_live',
    pg_temp.sync(u, 'sub_bt3', 'active', now()));
  perform pg_temp.rec('2 ... not stored', '0',
    (select count(*)::text from public.subscriptions where stripe_subscription_id = 'sub_bt3'));
  perform pg_temp.rec('2 ... and reported to the operator once', '1',
    (select count(*)::text from public.billing_emails where userid is null and kind = 'duplicate_subscription' and ref = 'sub_bt3'));

  perform public.billing_invoice_event('sub_bt2', false, now() + interval '2 seconds');
  perform pg_temp.rec('2 a failed payment is recorded', 'true',
    pg_temp.ask_as(u, 'select payment_failed::text from public.billing_status()'));
  perform public.billing_invoice_event('sub_bt2', true, now() + interval '3 seconds');
  perform pg_temp.rec('2 a paid invoice clears it', 'false',
    pg_temp.ask_as(u, 'select payment_failed::text from public.billing_status()'));
end
$$;


-- ---------------------------------------------------------------------
-- 3. Cancel at period end, and undo
-- ---------------------------------------------------------------------
do $$
declare
  u uuid := pg_temp.mk_user('cancel', 0);
begin
  perform pg_temp.sync(u, 'sub_bt4', 'active', now());
  perform pg_temp.sync(u, 'sub_bt4', 'active', now() + interval '1 second', true);
  perform pg_temp.rec('3 a subscription event alone links the customer (migration 87)', 'cus_bt4',
    (select stripe_customer_id from public.billing_customers where userid = u));
  perform pg_temp.rec('3 cancel scheduled: still subscribed', 'subscribed', public.billing_access_state(u, now()));
  perform pg_temp.rec('3 cancel scheduled: billing_status() says so', 'true',
    pg_temp.ask_as(u, 'select (cancel_at_period_end or cancel_at is not null)::text from public.billing_status()'));
  perform pg_temp.sync(u, 'sub_bt4', 'active', now() + interval '2 seconds', true);
  perform pg_temp.rec('3 the cancellation email, once', '1', pg_temp.emails(u, 'cancel_scheduled'));
  perform pg_temp.sync(u, 'sub_bt4', 'active', now() + interval '3 seconds', false);
  perform pg_temp.rec('3 undone: not scheduled any more', 'false',
    pg_temp.ask_as(u, 'select (cancel_at_period_end or cancel_at is not null)::text from public.billing_status()'));
end
$$;


-- ---------------------------------------------------------------------
-- 4. An ended account
-- ---------------------------------------------------------------------
do $$
declare
  u uuid := pg_temp.mk_user('ended', 0);
  v_acct uuid := gen_random_uuid();
begin
  -- An account row from when it had access, written as the owner.
  insert into public.accounts (id, userid, account_name, account_type) values (v_acct, u, 'bt', 'Checking');
  perform pg_temp.sync(u, 'sub_bt5', 'canceled', now(), false, now());

  perform pg_temp.rec('4 no insert through PostgREST', '42501', pg_temp.try_as(u,
    format('insert into public.accounts (userid, account_name, account_type) values (%L, ''bt2'', ''Checking'')', u)));
  -- An update matches no rows (or is refused): either way the row is intact.
  perform pg_temp.try_as(u, format('update public.accounts set account_name = ''x'' where id = %L', v_acct));
  perform pg_temp.rec('4 no update through PostgREST: the row is intact', 'bt',
    (select account_name from public.accounts where id = v_acct));
  perform pg_temp.rec('4 no write through a definer function', '42501',
    pg_temp.try_as(u, 'select public.record_day_opened()'));
  perform pg_temp.rec('4 reads its own rows (the export)', '1',
    pg_temp.ask_as(u, format('select count(*)::text from public.accounts where id = %L', v_acct)));
  perform pg_temp.rec('4 reports its time zone (migration 86)', 'ok',
    pg_temp.try_as(u, 'select public.report_time_zone(''America/New_York'')'));
  perform pg_temp.rec('4 ... stored on its own settings', 'America/New_York',
    (select timezone from public.settings where userid = u));
  -- Any other settings write: refused or 0 rows; the row is what matters.
  perform pg_temp.try_as(u, format('update public.settings set currency = ''XXX'' where userid = %L', u));
  perform pg_temp.rec('4 ... but no other settings write', 'USD',
    (select currency from public.settings where userid = u));
  perform pg_temp.rec('4 records a checkout consent (resubscribing)', 'ok',
    pg_temp.try_as(u, 'select public.record_checkout_consent(''cs_test_bt'', ''monthly'', ''v'', ''I agree'', ''{}''::jsonb)'));
  perform pg_temp.rec('4 delete_own_account() works without access', 'ok',
    pg_temp.try_as(u, 'select public.delete_own_account()'));
  perform pg_temp.rec('4 ... the account is gone', 'false', pg_temp.has_profile(u));
  perform pg_temp.rec('4 ... and its billing rows with it', '0',
    (select count(*)::text from public.subscriptions where userid = u));
end
$$;


-- ---------------------------------------------------------------------
-- 5. Launch-window reminders
-- ---------------------------------------------------------------------
do $$
declare
  u uuid := pg_temp.mk_user('window', 20);
  v_end date := ((select live_at from public.billing_launch where id) + interval '30 days')::date;
begin
  perform public.billing_daily_run(pg_temp.at(v_end - 15));
  perform pg_temp.rec('5 15 days before: nothing yet', '0', pg_temp.emails(u, 'launch_window_14'));
  perform public.billing_daily_run(pg_temp.at(v_end - 14));
  perform public.billing_daily_run(pg_temp.at(v_end - 10));
  perform pg_temp.rec('5 14 days before: the reminder, once', '1', pg_temp.emails(u, 'launch_window_14'));
  perform public.billing_daily_run(pg_temp.at(v_end - 3));
  perform public.billing_daily_run(pg_temp.at(v_end - 1));
  perform pg_temp.rec('5 3 days before: the last reminder, once', '1', pg_temp.emails(u, 'launch_window_3'));
end
$$;


-- ---------------------------------------------------------------------
-- 6. The 12-month job
-- ---------------------------------------------------------------------
do $$
declare
  u    uuid := pg_temp.mk_user('lapsed', 0);
  back uuid := pg_temp.mk_user('back', 0);
  v_d  date := (current_date + interval '12 months')::date;
begin
  perform pg_temp.sync(u, 'sub_bt6', 'canceled', now(), false, now());
  perform pg_temp.sync(back, 'sub_bt7', 'canceled', now(), false, now());
  perform pg_temp.rec('6 the deletion day is 12 months after it ended', v_d::text,
    public.billing_deletion_day(u, now())::text);
  perform pg_temp.rec('6 billing_status() shows the user the same day', v_d::text,
    pg_temp.ask_as(u, 'select deletion_on::text from public.billing_status()'));

  perform public.billing_daily_run(pg_temp.at(v_d - 31));
  perform pg_temp.rec('6 31 days before: no email', '0', pg_temp.emails(u, 'retention_30'));
  perform public.billing_daily_run(pg_temp.at(v_d - 30));
  perform public.billing_daily_run(pg_temp.at(v_d - 20));
  perform pg_temp.rec('6 30 days before: the email, once', '1', pg_temp.emails(u, 'retention_30'));
  perform public.billing_daily_run(pg_temp.at(v_d - 7));
  perform public.billing_daily_run(pg_temp.at(v_d - 6));
  perform pg_temp.rec('6 7 days before: the email, once', '1', pg_temp.emails(u, 'retention_7'));

  -- Delivered only in 'log' mode: reached nobody, so no deletion. The
  -- sender takes 50 at a time, oldest first, so everything else queued
  -- (other accounts on the project included) is set aside first.
  update public.billing_emails set sent_at = now(), last_status = 'test: set aside'
   where sent_at is null and not (userid = u and kind = 'retention_7');
  perform public.billing_emails_run(pg_temp.at(v_d - 7), 'log', null, null);
  perform pg_temp.rec('6 log mode records the email', 'logged',
    (select last_status from public.billing_emails where userid = u and kind = 'retention_7'));
  perform public.billing_daily_run(pg_temp.at(v_d));
  perform pg_temp.rec('6 on the day, a logged (unsent) warning: not deleted', 'true', pg_temp.has_profile(u));

  -- Resend accepted it, but only 3 days ago: still not deleted.
  update public.billing_emails set sent_at = pg_temp.at(v_d - 3), last_status = 'sent (HTTP 200)'
   where userid = u and kind = 'retention_7';
  perform public.billing_daily_run(pg_temp.at(v_d));
  perform pg_temp.rec('6 warned only 3 days before: not deleted', 'true', pg_temp.has_profile(u));

  update public.billing_emails set sent_at = pg_temp.at(v_d - 7) where userid = u and kind = 'retention_7';
  perform public.billing_daily_run(pg_temp.at(v_d - 1));
  perform pg_temp.rec('6 the day before: not deleted', 'true', pg_temp.has_profile(u));
  perform public.billing_daily_run(pg_temp.at(v_d));
  perform pg_temp.rec('6 on the day, warned 7 days before: deleted', 'false', pg_temp.has_profile(u));
  perform pg_temp.rec('6 ... through the same path: no auth user left', '0',
    (select count(*)::text from auth.users where id = u));

  -- Resubscribing before the day cancels it. The job queued back's
  -- 7-day email alongside u's (back lapsed the same day); mark it
  -- delivered 7 days before, so only the resubscription can stop it.
  perform pg_temp.rec('6 the job warned the other lapsed account too', '1', pg_temp.emails(back, 'retention_7'));
  update public.billing_emails set sent_at = pg_temp.at(v_d - 7), last_status = 'sent (HTTP 200)'
   where userid = back and kind = 'retention_7' and ref = v_d::text;
  perform pg_temp.sync(back, 'sub_bt8', 'active', now() + interval '1 second');
  perform public.billing_daily_run(pg_temp.at(v_d));
  perform pg_temp.rec('6 resubscribed: not deleted on the day', 'true', pg_temp.has_profile(back));
  perform pg_temp.rec('6 a new subscription on another customer never replaces the link', 'cus_bt7',
    (select stripe_customer_id from public.billing_customers where userid = back));
  perform pg_temp.rec('6 resubscribed: no deletion day', '<null>',
    coalesce(public.billing_deletion_day(back, pg_temp.at(v_d))::text, '<null>'));
end
$$;


-- ---------------------------------------------------------------------
-- 7. Before launch the job does nothing
-- ---------------------------------------------------------------------
do $$
declare
  u uuid := pg_temp.mk_user('prelaunch', 400);
  r record;
begin
  update public.billing_launch set live_at = null where id;
  select * into r from public.billing_daily_run(now() + interval '2 years');
  perform pg_temp.rec('7 live_at null: nothing queued, nothing deleted', '0 0', r.enqueued || ' ' || r.deleted);
  perform pg_temp.rec('7 ... and the account is there', 'true', pg_temp.has_profile(u));
end
$$;


-- The summary is the LAST row.
with tally as (
  select count(*) as total, count(*) filter (where not pass) as failed from bill_results
)
select check_ as check, expected, actual, pass
  from (select seq, check_, expected, actual, pass from bill_results
        union all
        select 2147483647, 'SUMMARY', 'ALL PASS (60 checks, 0 false)',
               t.total || ' rows, ' || t.failed || ' false -- '
                 || case when t.failed = 0 and t.total = 60 then 'ALL PASS' else 'NOT PASSED' end,
               t.failed = 0 and t.total = 60
          from tally t) x
 order by seq;

rollback;
