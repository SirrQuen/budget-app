-- =====================================================================
-- Existing users are safe (ruled 2026-12-07; docs/Payments.md section 13)
--
--   npx supabase db query --remote=tztbebdzlezlhvsbylsf -f docs/existing-users-safe-test.sql
--
-- It writes, then rolls back, so it isn't --read-only and the CLI asks
-- for confirmation: Matt runs it, on sorrel-dev. It is NOT for
-- production: it writes as real accounts (rolled back) to prove the
-- writes go through.
--
-- Production runs with billing_launch.live_at UNSET. This proves that
-- state, explicitly -- not only with live_at set:
--
--   1  With live_at unset, every account on the project is 'beta' and
--      has access, now and two years from now
--   2  Three existing accounts (the oldest) can write: a row through
--      RLS into accounts and transactions, an update, a delete, and a
--      SECURITY DEFINER write (record_day_opened); billing_status()
--      says beta; the app's redirect rule (hasAccess) reads that state
--   3  The 12-month job can't select anyone: billing_daily_run() five
--      years on queues nothing and deletes nothing, and no account has
--      a deletion day
--   4  Once live_at is set, a never-subscribed account from before
--      launch gets its deletion day 12 months after the launch window
--      ends -- never earlier -- and the job deletes nothing a day before
--      it
--   5  An account created after launch that never subscribed: 12 months
--      from signup (the same rule for everyone, ruled 2026-12-07)
--
-- live_at is changed only inside the transaction and rolls back. The
-- last row is the SUMMARY: ALL PASS only when every row is true and all
-- 21 checks are present (CLAUDE.md). No summary row is not a pass.
-- =====================================================================

begin;

set local timezone = 'UTC';

create temp table safe_results (
  seq      serial primary key,
  check_   text not null,
  expected text not null,
  actual   text not null,
  pass     boolean not null
);

create function pg_temp.rec(p_check text, p_expected text, p_actual text) returns void
language sql as $$
  insert into safe_results (check_, expected, actual, pass)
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

-- Everything one account does in a day of normal use, as that account:
-- 'ok' or the first failure's SQLSTATE and message.
create function pg_temp.writes_as(p_user uuid) returns text language plpgsql as $$
declare
  v_acct uuid;
  v_tx   uuid;
  v_cat  uuid;
  v      text := 'ok';
begin
  perform pg_temp.become(p_user);
  begin
    insert into public.accounts (userid, account_name, account_type, opening_balance)
    values (p_user, 'ZZ safe-test account', 'Checking', 0)
    returning id into v_acct;
    -- A non-transfer needs a category (transactions_category_required):
    -- the account's own, read through RLS.
    select c.id into v_cat from public.categories c
     where c.userid = p_user and c.category_type = 'Expense' and c.is_active
     order by c.id limit 1;
    insert into public.transactions (userid, accountid, categoryid, amount, transaction_type, transaction_date, description)
    -- Dated tomorrow: after the new account's anchor, so the anchor
    -- question (migration 62) doesn't apply.
    values (p_user, v_acct, v_cat, 1.00, 'Expense', current_date + 1, 'ZZ safe-test')
    returning id into v_tx;
    update public.transactions set description = 'ZZ safe-test edited' where id = v_tx;
    delete from public.transactions where id = v_tx;
    update public.settings set timezone = timezone where userid = p_user;
    perform public.record_day_opened();
  exception when others then
    v := sqlstate || ' ' || sqlerrm;
  end;
  perform pg_temp.unbecome();
  return v;
end
$$;

create function pg_temp.ask_as(p_user uuid, p_sql text) returns text language plpgsql as $$
declare v text;
begin
  perform pg_temp.become(p_user);
  execute p_sql into v;
  perform pg_temp.unbecome();
  return v;
end
$$;

-- The state production is in.
update public.billing_launch set live_at = null where id;

create temp table oldest as
select p.id, row_number() over (order by u.created_at) as n
  from public.profiles p join auth.users u on u.id = p.id
 order by u.created_at
 limit 3;


-- 1 --------------------------------------------------- everyone is beta
select pg_temp.rec('1.1 live_at unset: every account is beta now', '0',
  (select count(*)::text from public.profiles p where public.billing_access_state(p.id, now()) <> 'beta'));
select pg_temp.rec('1.2 ... and two years from now', '0',
  (select count(*)::text from public.profiles p
    where public.billing_access_state(p.id, now() + interval '2 years') <> 'beta'));
select pg_temp.rec('1.3 there are accounts to check', 'true',
  (select (count(*) >= 3)::text from public.profiles));


-- 2 -------------------------------------------- three accounts, in use
select pg_temp.rec('2.' || n || ' account ' || n || ' has access', 'true',
  pg_temp.ask_as(id, 'select public.has_access()::text')) from oldest order by n;
select pg_temp.rec('2.' || (n + 3) || ' account ' || n || ': billing_status says beta', 'beta',
  pg_temp.ask_as(id, 'select state from public.billing_status()')) from oldest order by n;
select pg_temp.rec('2.' || (n + 6) || ' account ' || n || ' writes: RLS insert, update, delete; a definer RPC', 'ok',
  pg_temp.writes_as(id)) from oldest order by n;


-- 3 --------------------------------------------- the 12-month job: nobody
select pg_temp.rec('3.1 live_at unset: the job five years on queues nothing, deletes nothing', '0 0',
  (select r.enqueued || ' ' || r.deleted from public.billing_daily_run(now() + interval '5 years') r));
select pg_temp.rec('3.2 no account has a deletion day', '0',
  (select count(*)::text from public.profiles p
    where public.billing_deletion_day(p.id, now() + interval '5 years') is not null));
select pg_temp.rec('3.3 every account is still there', 'true',
  (select (count(*) = (select count(*) from auth.users))::text from public.profiles));


-- 4 ------------------------------- after launch: from the window's end
-- A launch an hour from now; the oldest account never subscribed? Then
-- its deletion day is 12 months after the 30-day window. (An account
-- with a subscription row is skipped: its rule is the subscription's.)
update public.billing_launch set live_at = now() + interval '1 hour' where id;

create temp table pre as
select o.id from oldest o
 where not exists (select 1 from public.subscriptions s where s.userid = o.id)
 limit 1;

select pg_temp.rec('4.1 a pre-launch account that never subscribed exists to test', 'true',
  (select (count(*) = 1)::text from pre));
select pg_temp.rec('4.2 inside the launch window: no deletion day', '<null>',
  (select coalesce(public.billing_deletion_day(id, now() + interval '29 days')::text, '<null>') from pre));
select pg_temp.rec('4.3 after it: 12 months from the window''s end, in the account''s zone', 'true',
  (select (public.billing_deletion_day(id, now() + interval '40 days')
           = (public.user_day(id, (select live_at from public.billing_launch where id)
                                   + make_interval(days => public.billing_launch_window_days()))
              + interval '12 months')::date)::text from pre));
select pg_temp.rec('4.4 never earlier than 12 months after the window', 'true',
  (select (public.billing_deletion_day(id, now() + interval '40 days')
           >= ((select live_at from public.billing_launch where id) + interval '30 days' + interval '12 months')::date
              - 1)::text from pre));
select pg_temp.rec('4.5 the day before it, the job deletes nobody', '0',
  (select r.deleted::text from public.billing_daily_run(now() + interval '30 days' + interval '12 months' - interval '2 days') r));


-- 5 ----------------------------------- signed up after launch, no plan
create temp table post as select gen_random_uuid() as id;
insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
select id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
       'safe-test-post@example.invalid', '{}'::jsonb, '{"first_name": "Safe"}'::jsonb,
       now() + interval '2 days', now()
  from post;
select pg_temp.rec('5.1 after launch, never subscribed: 12 months from signup', 'true',
  (select (public.billing_deletion_day(id, now() + interval '3 days')
           = (public.user_day(id, now() + interval '2 days') + interval '12 months')::date)::text from post));


-- The summary is the LAST row.
with tally as (
  select count(*) as total, count(*) filter (where not pass) as failed from safe_results
)
select check_ as check, expected, actual, pass
  from (select seq, check_, expected, actual, pass from safe_results
        union all
        select 2147483647, 'SUMMARY', 'ALL PASS (21 checks, 0 false)',
               t.total || ' rows, ' || t.failed || ' false -- '
                 || case when t.failed = 0 and t.total = 21 then 'ALL PASS' else 'NOT PASSED' end,
               t.failed = 0 and t.total = 21
          from tally t) x
 order by seq;

rollback;
