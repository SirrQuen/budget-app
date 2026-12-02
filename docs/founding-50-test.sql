-- =====================================================================
-- Founding 50 test (migration 84, docs/Founding-Gardeners.md)
--
--   npx supabase db query --remote=tztbebdzlezlhvsbylsf -f docs/founding-50-test.sql
--
-- It writes, then rolls back, so it isn't --read-only and the CLI asks
-- for confirmation: Matt runs it. Self-cleaning: throwaway users, one
-- transaction, ROLLBACK. Cleanup check (must be 0):
--   select count(*) from auth.users where email like 'f50-test-%@example.invalid';
--
-- Every survey and status call runs AS the user (role authenticated,
-- request.jwt.claims set), as PostgREST does. Fixture rows the app can
-- only write through a function (activity days, the counter) are written
-- as the table owner. Settings.timezone is null for every test user, so
-- their zone is UTC; the session is pinned to UTC to match.
--
-- founding_programme_start() is REPLACED inside the transaction with
-- current_date - 30, so a window can already be over today; the real
-- date is checked first. The replacement rolls back with everything else.
-- So does every change to founding_places: the counter is saved, set to
-- known values, and never committed.
--
--   1  The real programme start, and a new account's window on it
--   1b The gate: the day before the start, nothing kept; on the day, kept
--   2  The window starts at greatest(created day, programme start)
--   3  Days opened: one row per day; outside the window doesn't count
--   4  The survey: not before day 21; a non-qualifier gets no place
--   5  The cap: places 48, (deleted), 49, 50, then the 51st refused;
--      a deleted member's place is never reissued; a repeat refused
--   6  Isolation: nobody reads another user's rows; no direct writes
--   7  Invite codes: set, well-formed, distinct, not user-updatable
--
-- The last row is the SUMMARY: ALL PASS only when every row is true and
-- all 52 checks are present (CLAUDE.md). No summary row is not a pass.
-- =====================================================================

begin;

set local timezone = 'UTC';

create temp table f50_results (
  seq      serial primary key,
  check_   text not null,
  expected text not null,
  actual   text not null,
  pass     boolean not null
);

create function pg_temp.rec(p_check text, p_expected text, p_actual text) returns void
language sql as $$
  insert into f50_results (check_, expected, actual, pass)
  values (p_check, p_expected, coalesce(p_actual, '<null>'), coalesce(p_expected = p_actual, false))
$$;

create function pg_temp.become(p_user uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end
$$;

create function pg_temp.become_anon() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  execute 'set local role anon';
end
$$;

create function pg_temp.unbecome() returns void language plpgsql as $$
begin
  execute 'set local role none';
  perform set_config('request.jwt.claims', '', true);
end
$$;

-- A throwaway user whose account was created p_days_ago days ago. The
-- trigger builds the profile (and its invite code), settings, categories.
create function pg_temp.mk_user(p_tag text, p_days_ago int) returns uuid language plpgsql as $$
declare v uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email,
                          raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values (v, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          'f50-test-' || p_tag || '@example.invalid', '{}'::jsonb,
          jsonb_build_object('first_name', 'F50', 'last_name', p_tag),
          now() - make_interval(days => p_days_ago), now());
  return v;
end
$$;

-- p_n consecutive days opened, from p_from, written as the owner.
create function pg_temp.open_days(p_user uuid, p_from date, p_n int) returns void language sql as $$
  insert into public.user_activity_days (userid, day)
  select p_user, p_from + g from generate_series(0, p_n - 1) g
$$;

-- The survey, as the user. Returns the function's answer or the error.
create function pg_temp.survey(p_user uuid) returns text language plpgsql as $$
declare v text;
begin
  perform pg_temp.become(p_user);
  begin
    v := public.submit_beta_survey(4::smallint, 'used_goals', '  ', 'Shared budgets', 'pay_maybe');
  exception when others then
    v := sqlstate || ' ' || sqlerrm;
  end;
  perform pg_temp.unbecome();
  return v;
end
$$;

-- founding_status() as the user, as text: place|window_start|days|answered.
create function pg_temp.status(p_user uuid) returns text language plpgsql as $$
declare v text;
begin
  perform pg_temp.become(p_user);
  select concat_ws('|', coalesce(s.place::text, 'null'), s.window_start, s.days_opened, s.survey_answered)
    into v from public.founding_status() s;
  perform pg_temp.unbecome();
  return v;
end
$$;

-- A statement as a user (or anon): 'ok' or the SQLSTATE.
create function pg_temp.try_as(p_user uuid, p_sql text) returns text language plpgsql as $$
declare v text := 'ok';
begin
  if p_user is null then perform pg_temp.become_anon(); else perform pg_temp.become(p_user); end if;
  begin
    execute p_sql;
  exception when others then
    v := sqlstate;
  end;
  perform pg_temp.unbecome();
  return v;
end
$$;

-- count(*) of a query as a user.
create function pg_temp.count_as(p_user uuid, p_sql text) returns bigint language plpgsql as $$
declare v bigint;
begin
  perform pg_temp.become(p_user);
  execute p_sql into v;
  perform pg_temp.unbecome();
  return v;
end
$$;


-- ---------------------------------------------------------------------
-- 1. The real programme start
-- ---------------------------------------------------------------------
do $$
declare
  u_new uuid := pg_temp.mk_user('new', 0);
  v_real date := public.founding_programme_start();
begin
  perform pg_temp.rec('1 founding_programme_start() is lib/founding.ts PROGRAMME_START',
    '2026-12-05', v_real::text);
  -- Created today: the window starts at greatest(today, the programme start).
  perform pg_temp.rec('1 a new account''s window starts at greatest(created day, programme start)',
    greatest(current_date, v_real)::text, split_part(pg_temp.status(u_new), '|', 2));
end
$$;

-- ---------------------------------------------------------------------
-- 1b. The gate (ruled 2026-12-01): before the start nothing is kept --
--     no day opened, no where-you-heard, no friend's code -- and on the
--     start day all three are. current_date is the user's day (UTC here,
--     as for anon in a request).
-- ---------------------------------------------------------------------
-- One application as anon: 'ok' or the SQLSTATE.
create function pg_temp.beta(p_email text, p_heard text, p_code text) returns text language plpgsql as $$
declare v text := 'ok';
begin
  perform pg_temp.become_anon();
  begin
    perform public.submit_beta_application(
      p_email, 'F50 Gate', 'age_25_34', 'describes_other', 'experience_some',
      array['method_other'], 'challenge_bills', 'want_safe_to_spend', 'available_yes',
      'comfortable_yes', 'frequency_daily', 'reason_other', p_heard, p_code, true, '');
  exception when others then
    v := sqlstate;
  end;
  perform pg_temp.unbecome();
  return v;
end
$$;

-- The programme starts tomorrow.
create or replace function public.founding_programme_start()
returns date language sql stable set search_path to '' as $$ select current_date + 1 $$;

do $$
declare
  u uuid := pg_temp.mk_user('gate-before', 5);
  n bigint;
  v text;
begin
  perform pg_temp.become(u);
  perform public.record_day_opened();
  perform pg_temp.unbecome();
  select count(*) into n from public.user_activity_days where userid = u;
  perform pg_temp.rec('1b the day before: record_day_opened() keeps nothing', '0', n::text);

  v := pg_temp.beta('f50-test-gate-1@example.invalid', 'heard_friend', 'roselle-zz99');
  select coalesce(b.heard_from, 'null') || ' ' || coalesce(b.invite_code_entered, 'null') into v
    from public.beta_applications b where b.email = 'f50-test-gate-1@example.invalid';
  perform pg_temp.rec('1b the day before: where-you-heard and a code sent are not kept', 'null null', v);

  perform pg_temp.rec('1b the day before: an application without where-you-heard is accepted', 'ok',
    pg_temp.beta('f50-test-gate-2@example.invalid', null, ''));
end
$$;

-- The programme starts today.
create or replace function public.founding_programme_start()
returns date language sql stable set search_path to '' as $$ select current_date $$;

do $$
declare
  u uuid := pg_temp.mk_user('gate-on', 5);
  n bigint;
  v text;
begin
  perform pg_temp.become(u);
  perform public.record_day_opened();
  perform pg_temp.unbecome();
  select count(*) into n from public.user_activity_days where userid = u and day = current_date;
  perform pg_temp.rec('1b on the day: record_day_opened() keeps today', '1', n::text);

  perform pg_temp.rec('1b on the day: an application without where-you-heard is refused', '22023',
    pg_temp.beta('f50-test-gate-3@example.invalid', null, ''));

  v := pg_temp.beta('f50-test-gate-4@example.invalid', 'heard_friend', 'roselle-zz99');
  select coalesce(b.heard_from, 'null') || ' ' || coalesce(b.invite_code_entered, 'null') into v
    from public.beta_applications b where b.email = 'f50-test-gate-4@example.invalid';
  perform pg_temp.rec('1b on the day: where-you-heard and the code are kept', 'heard_friend ROSELLE-ZZ99', v);
end
$$;

-- From here on, the programme started 30 days ago.
create or replace function public.founding_programme_start()
returns date language sql stable set search_path to '' as $$ select current_date - 30 $$;


-- ---------------------------------------------------------------------
-- 2. The window's start
-- ---------------------------------------------------------------------
do $$
declare
  u_old  uuid := pg_temp.mk_user('old', 40);   -- older than the programme
  u_mid  uuid := pg_temp.mk_user('mid', 25);   -- joined after it started
begin
  perform pg_temp.rec('2 account older than the programme: window starts at the programme start',
    (current_date - 30)::text, split_part(pg_temp.status(u_old), '|', 2));
  perform pg_temp.rec('2 account newer than the programme: window starts at its created day',
    (current_date - 25)::text, split_part(pg_temp.status(u_mid), '|', 2));
end
$$;


-- ---------------------------------------------------------------------
-- 3. Days opened
-- ---------------------------------------------------------------------
do $$
declare
  u uuid := pg_temp.mk_user('days', 40);
  v text;
  n bigint;
begin
  -- record_day_opened() twice: one row, today.
  perform pg_temp.become(u);
  perform public.record_day_opened();
  perform public.record_day_opened();
  perform pg_temp.unbecome();
  select count(*) into n from public.user_activity_days where userid = u;
  perform pg_temp.rec('3 record_day_opened() twice: one row', '1', n::text);
  select count(*) into n from public.user_activity_days where userid = u and day = current_date;
  perform pg_temp.rec('3 ... and it is today', '1', n::text);

  -- Days before the window (the programme start) don't count; nor after day 21.
  -- Window: current_date - 30 .. current_date - 10.
  perform pg_temp.open_days(u, current_date - 40, 8);  -- all before the window
  perform pg_temp.open_days(u, current_date - 30, 9);  -- 9 inside
  perform pg_temp.open_days(u, current_date - 9, 5);   -- after day 21 (today's row already there)
  perform pg_temp.rec('3 days opened counts the window only', '9', split_part(pg_temp.status(u), '|', 3));

  -- anon can't record a day.
  v := pg_temp.try_as(null, 'select public.record_day_opened()');
  perform pg_temp.rec('3 anon: record_day_opened() refused', '42501', v);
end
$$;


-- ---------------------------------------------------------------------
-- 4. The survey's gate, and a non-qualifier
-- ---------------------------------------------------------------------
do $$
declare
  u_early uuid := pg_temp.mk_user('early', 5);   -- window started 5 days ago
  u_short uuid := pg_temp.mk_user('short', 40);  -- 9 days in the window
  v_before smallint;
  v_after smallint;
  v text;
  r public.beta_survey_responses;
  n bigint;
begin
  select next_place into v_before from public.founding_places;

  v := pg_temp.survey(u_early);
  perform pg_temp.rec('4 before day 21: refused', 'P0001 survey_not_open', v);
  select count(*) into n from public.beta_survey_responses where userid = u_early;
  perform pg_temp.rec('4 ... and nothing stored', '0', n::text);

  perform pg_temp.open_days(u_short, current_date - 30, 9);
  v := pg_temp.survey(u_short);
  perform pg_temp.rec('4 nine days: recorded, no place', 'recorded', v);
  select * into r from public.beta_survey_responses where userid = u_short;
  perform pg_temp.rec('4 ... the answers, trimmed, with the count and the decision',
    '4|used_goals|null|Shared budgets|pay_maybe|9|false',
    concat_ws('|', r.usefulness, r.most_used, coalesce(r.confusing, 'null'), r.missing, r.would_pay,
              r.days_opened, r.qualified::text));
  select count(*) into n from public.founding_members where userid = u_short;
  perform pg_temp.rec('4 ... no member row', '0', n::text);
  select next_place into v_after from public.founding_places;
  perform pg_temp.rec('4 ... the counter didn''t move', v_before::text, v_after::text);
end
$$;


-- ---------------------------------------------------------------------
-- 5. The cap
-- ---------------------------------------------------------------------
do $$
declare
  u_d uuid := pg_temp.mk_user('d', 40);
  u_e uuid := pg_temp.mk_user('e', 40);
  u_f uuid := pg_temp.mk_user('f', 40);
  u_g uuid := pg_temp.mk_user('g', 40);
  v text;
  n bigint;
  v_next smallint;
begin
  foreach v in array array[u_d::text, u_e::text, u_f::text, u_g::text] loop
    perform pg_temp.open_days(v::uuid, current_date - 30, 12);
  end loop;

  -- Places 48-50 must be free on this project for the fixture to mean
  -- anything; a real member there fails this row loudly.
  select count(*) into n from public.founding_members where place between 48 and 50;
  perform pg_temp.rec('5 precondition: places 48-50 free on this project', '0', n::text);

  -- 47 places given (rolled back).
  update public.founding_places set next_place = 48 where id;

  v := pg_temp.survey(u_d);
  perform pg_temp.rec('5 qualifier: place 48', 'founding:48', v);
  perform pg_temp.rec('5 ... founding_status() shows it', '48', split_part(pg_temp.status(u_d), '|', 1));

  -- D deletes their account, the app's own way.
  perform pg_temp.become(u_d);
  perform public.delete_own_account();
  perform pg_temp.unbecome();
  select count(*) into n from public.founding_members where userid = u_d;
  perform pg_temp.rec('5 deleted account: member row gone with it', '0', n::text);
  select count(*) into n from public.beta_survey_responses where userid = u_d;
  perform pg_temp.rec('5 deleted account: survey answers gone with it', '0', n::text);
  select count(*) into n from public.user_activity_days where userid = u_d;
  perform pg_temp.rec('5 deleted account: days opened gone with it', '0', n::text);

  v := pg_temp.survey(u_e);
  perform pg_temp.rec('5 next qualifier: 49, place 48 never reissued', 'founding:49', v);
  select count(*) into n from public.founding_members where place = 48;
  perform pg_temp.rec('5 ... nobody holds 48', '0', n::text);

  v := pg_temp.survey(u_e);
  perform pg_temp.rec('5 a repeat survey: refused', 'P0001 survey_already_answered', v);
  select count(*) into n from public.beta_survey_responses where userid = u_e;
  perform pg_temp.rec('5 ... one response', '1', n::text);
  select next_place into v_next from public.founding_places;
  perform pg_temp.rec('5 ... and the counter didn''t move', '50', v_next::text);

  v := pg_temp.survey(u_f);
  perform pg_temp.rec('5 the 50th place', 'founding:50', v);

  v := pg_temp.survey(u_g);
  perform pg_temp.rec('5 the 51st qualifier: answers kept, no place', 'qualified', v);
  select count(*) into n from public.founding_members where userid = u_g;
  perform pg_temp.rec('5 ... no member row', '0', n::text);
  select qualified::text into v from public.beta_survey_responses where userid = u_g;
  perform pg_temp.rec('5 ... recorded as qualified', 'true', v);
  select next_place into v_next from public.founding_places;
  perform pg_temp.rec('5 ... the counter stops at 51', '51', v_next::text);
  select count(*) into n from public.founding_members where place > 50 or place < 1;
  perform pg_temp.rec('5 no place outside 1-50', '0', n::text);

  -- The table's own backstops, as the owner.
  begin
    update public.founding_places set next_place = 52 where id;
    v := 'ok';
  exception when others then v := sqlstate;
  end;
  perform pg_temp.rec('5 the counter can''t pass 51', '23514', v);
  begin
    insert into public.founding_members (userid, place) values (u_g, 49);
    v := 'ok';
  exception when others then v := sqlstate;
  end;
  perform pg_temp.rec('5 a place can''t be given twice', '23505', v);
  begin
    insert into public.founding_places default values;
    v := 'ok';
  exception when others then v := sqlstate;
  end;
  perform pg_temp.rec('5 there is only one counter row', '23505', v);
end
$$;


-- ---------------------------------------------------------------------
-- 6. Isolation
-- ---------------------------------------------------------------------
do $$
declare
  a uuid := (select id from auth.users where email = 'f50-test-e@example.invalid');  -- member #49
  b uuid := pg_temp.mk_user('b', 40);
  n bigint;
  v text;
begin
  perform pg_temp.open_days(b, current_date - 30, 3);

  foreach v in array array['user_activity_days', 'beta_survey_responses', 'founding_members'] loop
    n := pg_temp.count_as(a, format('select count(*) from public.%I where userid = %L', v, a));
    perform pg_temp.rec('6 control: A reads own ' || v, '1+', case when n > 0 then '1+' else n::text end);
    n := pg_temp.count_as(b, format('select count(*) from public.%I where userid <> %L', v, b));
    perform pg_temp.rec('6 B reads no one else''s ' || v, '0', n::text);
  end loop;

  perform pg_temp.rec('6 B can''t read the counter', '42501',
    pg_temp.try_as(b, 'select count(*) from public.founding_places'));
  perform pg_temp.rec('6 B can''t move the counter', '42501',
    pg_temp.try_as(b, 'update public.founding_places set next_place = 1 where id'));
  perform pg_temp.rec('6 B can''t insert a day directly', '42501',
    pg_temp.try_as(b, format('insert into public.user_activity_days (userid, day) values (%L, current_date - 1)', b)));
  perform pg_temp.rec('6 B can''t give themselves a place', '42501',
    pg_temp.try_as(b, format('insert into public.founding_members (userid, place) values (%L, 1)', b)));
  perform pg_temp.rec('6 B can''t write a survey row directly', '42501',
    pg_temp.try_as(b, format('insert into public.beta_survey_responses (userid, usefulness, most_used, would_pay, days_opened, qualified) values (%L, 5, ''used_goals'', ''pay_yes'', 21, true)', b)));
  perform pg_temp.rec('6 B''s status is B''s own: no place, 3 days',
    'null|3', split_part(pg_temp.status(b), '|', 1) || '|' || split_part(pg_temp.status(b), '|', 3));
  perform pg_temp.rec('6 anon can''t read anyone''s status', '42501',
    pg_temp.try_as(null, 'select * from public.founding_status()'));
end
$$;


-- ---------------------------------------------------------------------
-- 7. Invite codes
-- ---------------------------------------------------------------------
do $$
declare
  b uuid := (select id from auth.users where email = 'f50-test-b@example.invalid');
  n bigint;
  v text;
begin
  select count(*) into n from public.profiles p join auth.users u on u.id = p.id
   where u.email like 'f50-test-%@example.invalid'
     and p.invite_code !~ '^ROSELLE-[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{4}$';
  perform pg_temp.rec('7 every test account has a well-formed code', '0', n::text);
  select count(*) - count(distinct invite_code) into n from public.profiles;
  perform pg_temp.rec('7 codes are distinct across every profile', '0', n::text);
  select count(*) into n from public.profiles where invite_code is null;
  perform pg_temp.rec('7 no profile without a code (backfill)', '0', n::text);
  perform pg_temp.rec('7 a user can''t change their own code', '42501',
    pg_temp.try_as(b, format('update public.profiles set invite_code = ''ROSELLE-AAAA'' where id = %L', b)));
  v := pg_temp.count_as(b,
    format('select count(*) from public.profiles where id = %L and invite_code is not null', b))::text;
  perform pg_temp.rec('7 a user reads their own code', '1', v);
end
$$;


-- The summary is the LAST row.
with tally as (
  select count(*) as total, count(*) filter (where not pass) as failed from f50_results
)
select check_ as check, expected, actual, pass
  from (select seq, check_, expected, actual, pass from f50_results
        union all
        select 2147483647, 'SUMMARY', 'ALL PASS (58 checks, 0 false)',
               t.total || ' rows, ' || t.failed || ' false -- '
                 || case when t.failed = 0 and t.total = 58 then 'ALL PASS' else 'NOT PASSED' end,
               t.failed = 0 and t.total = 58
          from tally t) x
 order by seq;

rollback;
