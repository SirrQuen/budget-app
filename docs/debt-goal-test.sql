-- =====================================================================
-- Debt goals that follow a card (migrations 70, 83)
--
--   npx supabase db query --remote=tztbebdzlezlhvsbylsf -f docs/debt-goal-test.sql
--
-- Writes, then rolls back: Matt runs it (CLAUDE.md). Returns one row per
-- assertion; a run is clean only when every `pass` is true. Throwaway
-- users, one transaction, ROLLBACK. Cleanup check (must be 0):
--   select count(*) from auth.users where email like 'dg-test-%@example.invalid';
--
-- The card owes $2,000 when the goal starts following it. Dates are
-- relative to today (the session's day; the test users have no timezone,
-- so their day is UTC's, the same as the session's).
--
--   1  is_liability_account_type(): Credit Card and Loan only.
--   2  Linking is refused for a goal that isn't Debt Payoff, an account
--      that isn't a liability, a card that owes nothing, and a direct
--      write to the link columns (42501).
--   3  Linked: starting $2,000, owed $2,000, 0%, to go $2,000. The goal's
--      earlier hand entries stay in its history (v_goal_money) and don't
--      count.
--   4  A followed goal takes no contribution and no linked transaction.
--   5  A $500 payment: owed $1,500, 25%, to go $1,500.
--   6  $30 of interest logged: to go $1,530, 23.5% -- the true figure.
--   7  A followed goal holds nothing in safe to spend.
--   8  Paying to zero completes it (once): 100%, to go $0. In the gap
--      before completed_at is written (owner clears it), the view still
--      reads paid off -- is_paid_off, 100%, $0 to go -- never 100% alone.
--   9  STICKY: a later charge doesn't reopen it, and editing that later
--      charge doesn't either. The goal rests at 100%.
--  10  Deleting the payment that completed it (dated before the
--      completion day) reopens it.
--  11  Paying again completes it again. A NEW charge dated on the
--      completion day (as an import would add) reopens it, showing what's
--      to go; paying that completes it again. Owing a cent reads 99.9%,
--      never 100%.
--  12  Unlinking a paid-off goal keeps it paid off: one carried-over
--      contribution of the starting balance; target = history + that.
--  13  Unlinking a goal part-way keeps "to go": a $1,000 loan, $300 paid,
--      unlinks to $300 carried over and $700 to go.
--  14  Changing a followed goal's type is refused until it's unlinked.
--  15  Archiving the card unlinks its goal, keeping the number.
--  16  RLS: another user can't link my goal, or their goal to my card,
--      and calling sync_card_goal_completion() on my goal changes nothing.
--  17  v_goal_progress and v_goal_monthly_holds carry production's ACL
--      and are security_invoker.
--  18  user_day() after migration 71 equals 70's inline expression for a
--      null zone, an unknown name, a wrong-case name, no settings row and
--      a real zone (which must move the day: the control).
--  19-26  Part B, migration 83: the card's breakdown (see the header
--      above section 19).
-- =====================================================================

begin;

create temp table dg_results (
  seq      serial primary key,
  check_   text not null,
  expected text not null,
  actual   text not null,
  pass     boolean not null
);
grant insert, select on dg_results to authenticated;
grant usage on sequence dg_results_seq_seq to authenticated;

create function pg_temp.rec(p_check text, p_expected text, p_actual text) returns void
language sql as $$
  insert into dg_results (check_, expected, actual, pass)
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

-- The SQLSTATE a statement raises, or 'ok'.
create function pg_temp.state_of(p_sql text) returns text language plpgsql as $$
begin
  execute p_sql;
  return 'ok';
exception when others then
  return sqlstate;
end
$$;

insert into auth.users (id, instance_id, aud, role, email,
                        raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values ('d9000000-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000000',
        'authenticated', 'authenticated', 'dg-test-a@example.invalid', '{}'::jsonb,
        '{"first_name": "Dg", "last_name": "Test"}'::jsonb, now(), now()),
       ('d9000000-0000-4000-8000-000000000002', '00000000-0000-0000-0000-000000000000',
        'authenticated', 'authenticated', 'dg-test-b@example.invalid', '{}'::jsonb,
        '{"first_name": "Dg", "last_name": "Other"}'::jsonb, now(), now());

do $$
declare
  u       constant uuid := 'd9000000-0000-4000-8000-000000000001';
  other   constant uuid := 'd9000000-0000-4000-8000-000000000002';
  chk     constant uuid := 'd9000000-0000-4000-8000-000000000011';
  visa    constant uuid := 'd9000000-0000-4000-8000-000000000012';
  loan    constant uuid := 'd9000000-0000-4000-8000-000000000013';
  paid    constant uuid := 'd9000000-0000-4000-8000-000000000014';
  card2   constant uuid := 'd9000000-0000-4000-8000-000000000015';
  o_card  constant uuid := 'd9000000-0000-4000-8000-000000000021';
  g       constant uuid := 'd9000000-0000-4000-8000-000000000031';
  g_trip  constant uuid := 'd9000000-0000-4000-8000-000000000032';
  g_loan  constant uuid := 'd9000000-0000-4000-8000-000000000033';
  g_arch  constant uuid := 'd9000000-0000-4000-8000-000000000034';
  o_goal  constant uuid := 'd9000000-0000-4000-8000-000000000041';
  p1      uuid := gen_random_uuid();
  p2      uuid := gen_random_uuid();
  p3      uuid := gen_random_uuid();
  p4      uuid := gen_random_uuid();
  p5      uuid := gen_random_uuid();
  p6      uuid := gen_random_uuid();
  p7      uuid := gen_random_uuid();
  p8      uuid := gen_random_uuid();
  cat     uuid;
  charge  uuid;
  v       record;
  t       text;
  n       bigint;
begin
  perform pg_temp.become(u);

  insert into public.accounts (id, userid, account_name, account_type, opening_balance, opening_date)
  values (chk,   u, 'DG checking', 'Checking',    9000,  current_date - 60),
         (visa,  u, 'DG Visa',     'Credit Card', -2000, current_date - 60),
         (loan,  u, 'DG loan',     'Loan',        -1000, current_date - 60),
         (paid,  u, 'DG paid',     'Credit Card', 0,     current_date - 60),
         (card2, u, 'DG card two', 'Credit Card', -400,  current_date - 60);

  select id into cat from public.categories where userid = u and category_type = 'Expense' order by category_name limit 1;

  insert into public.goals (id, userid, goal_name, goal_type, target_amount, monthly_contribution)
  values (g,      u, 'Visa payoff', 'Debt Payoff', 2000, 300),
         (g_trip, u, 'Trip',        'Vacation',    1000, null),
         (g_loan, u, 'Loan payoff', 'Debt Payoff', 1000, null),
         (g_arch, u, 'Card two',    'Debt Payoff', 400,  null);

  -- Two earlier hand entries: they stay in the goal's history.
  insert into public.goal_contributions (userid, goalid, amount, date, funding_method)
  values (u, g, 100, current_date - 40, 'manual'),
         (u, g, 100, current_date - 30, 'manual');

  -- 1 ------------------------------------------------------------------
  perform pg_temp.rec('1 Credit Card and Loan are liabilities', 'true,true',
    public.is_liability_account_type('Credit Card')::text || ',' || public.is_liability_account_type('Loan')::text);
  select count(*) into n from unnest(array['Checking', 'Savings', 'Cash', 'Investment', 'Other']) x(k)
   where public.is_liability_account_type(x.k);
  perform pg_temp.rec('1 nothing else is', '0', n::text);
  perform pg_temp.rec('1 null is not', 'false', public.is_liability_account_type(null)::text);

  -- 2 ------------------------------------------------------------------
  perform pg_temp.rec('2 a vacation goal can''t follow a card', '23514',
    pg_temp.state_of(format('select public.link_goal_to_card(%L, %L)', g_trip, visa)));
  perform pg_temp.rec('2 a goal can''t follow checking', '23514',
    pg_temp.state_of(format('select public.link_goal_to_card(%L, %L)', g, chk)));
  perform pg_temp.rec('2 a card that owes nothing can''t be followed', '23514',
    pg_temp.state_of(format('select public.link_goal_to_card(%L, %L)', g, paid)));
  perform pg_temp.rec('2 writing the link columns directly is refused', '42501',
    pg_temp.state_of(format('update public.goals set tracking_method = %L, accountid = %L, starting_balance = 2000, linked_at = now() where id = %L', 'LinkedAccount', visa, g)));

  -- 3 ------------------------------------------------------------------
  perform public.link_goal_to_card(g, visa);
  select * into v from public.v_goal_progress where goal_id = g;
  perform pg_temp.rec('3 starting balance recorded', '2000.00', v.starting_balance::text);
  perform pg_temp.rec('3 linked: owed, to go, meter', '2000.00|2000.00|0.0',
    v.owed_amount::numeric(12,2)::text || '|' || v.remaining_amount::numeric(12,2)::text || '|' || v.pct_complete::text);
  perform pg_temp.rec('3 the account name is carried', 'DG Visa', v.linked_account_name);
  select count(*) into n from public.v_goal_money where goalid = g;
  perform pg_temp.rec('3 earlier hand entries stay in its history', '2', n::text);
  perform pg_temp.rec('3 and don''t count', '0.00', v.contributed_amount::numeric(12,2)::text);

  -- 4 ------------------------------------------------------------------
  perform pg_temp.rec('4 no contribution to a followed goal', '23514',
    pg_temp.state_of(format('insert into public.goal_contributions (userid, goalid, amount, date, funding_method) values (%L, %L, 50, current_date, %L)', u, g, 'manual')));
  perform pg_temp.rec('4 no transaction linked to a followed goal', '23514',
    pg_temp.state_of(format('insert into public.transactions (userid, accountid, categoryid, amount, transaction_type, transaction_date, description, goalid) values (%L, %L, %L, 50, %L, current_date, %L, %L)', u, chk, cat, 'Expense', 'For a followed goal', g)));

  -- 5 ------------------------------------------------------------------
  insert into public.transactions (userid, accountid, amount, transaction_type, transaction_date, description, transfer_group_id)
  values (u, chk,  500, 'Expense', current_date - 12, 'Visa payment', p1),
         (u, visa, 500, 'Income',  current_date - 12, 'Visa payment', p1);
  select * into v from public.v_goal_progress where goal_id = g;
  perform pg_temp.rec('5 a payment moves owed, to go and the meter', '1500.00|1500.00|25.0',
    v.owed_amount::numeric(12,2)::text || '|' || v.remaining_amount::numeric(12,2)::text || '|' || v.pct_complete::text);

  -- 6 ------------------------------------------------------------------
  insert into public.transactions (userid, accountid, categoryid, amount, transaction_type, transaction_date, description)
  values (u, visa, cat, 30, 'Expense', current_date - 11, 'Interest');
  select * into v from public.v_goal_progress where goal_id = g;
  perform pg_temp.rec('6 interest moves to go up, the meter down -- the true figure', '1530.00|23.5',
    v.remaining_amount::numeric(12,2)::text || '|' || v.pct_complete::text);
  perform pg_temp.rec('6 not complete', '<null>', coalesce(v.completed_at::text, '<null>'));

  -- 7 ------------------------------------------------------------------
  select count(*) into n from public.v_goal_monthly_holds where goalid = g;
  perform pg_temp.rec('7 a followed goal holds nothing', '0', n::text);

  -- 8 ------------------------------------------------------------------
  insert into public.transactions (userid, accountid, amount, transaction_type, transaction_date, description, transfer_group_id)
  values (u, chk,  1530, 'Expense', current_date - 10, 'Visa payoff payment', p2),
         (u, visa, 1530, 'Income',  current_date - 10, 'Visa payoff payment', p2);
  select * into v from public.v_goal_progress where goal_id = g;
  perform pg_temp.rec('8 paid to zero: complete, 100%, $0 to go', 'true|100.0|0.00',
    (v.completed_at is not null)::text || '|' || v.pct_complete::text || '|' || v.remaining_amount::numeric(12,2)::text);
  perform pg_temp.rec('8 is_paid_off', 'true', v.is_paid_off::text);

  -- The gap: owing nothing, completed_at not yet written.
  perform pg_temp.unbecome();
  perform set_config('sorrel.goal_completion', 'on', true);
  update public.goals set completed_at = null where id = g;
  perform set_config('sorrel.goal_completion', '', true);
  perform pg_temp.become(u);
  select * into v from public.v_goal_progress where goal_id = g;
  perform pg_temp.rec('8 the gap reads paid off, no date: is_paid_off, 100%, $0 to go, completed_at null',
    'true|100.0|0.00|<null>',
    v.is_paid_off::text || '|' || v.pct_complete::text || '|' || v.remaining_amount::numeric(12,2)::text || '|' || coalesce(v.completed_at::text, '<null>'));

  -- Recorded nine days ago, as if the completing payment were entered then
  -- (owner, through the completion gate), so "after the completion day"
  -- has room.
  perform pg_temp.unbecome();
  perform set_config('sorrel.goal_completion', 'on', true);
  update public.goals set completed_at = now() - interval '9 days' where id = g;
  perform set_config('sorrel.goal_completion', '', true);
  perform pg_temp.become(u);

  -- 9 ------------------------------------------------------------------
  insert into public.transactions (userid, accountid, categoryid, amount, transaction_type, transaction_date, description)
  values (u, visa, cat, 40, 'Expense', current_date - 2, 'New charge')
  returning id into charge;
  select * into v from public.v_goal_progress where goal_id = g;
  perform pg_temp.rec('9 a later charge doesn''t reopen it', 'true', (v.completed_at is not null)::text);
  perform pg_temp.rec('9 it rests at 100%, nothing to go', '100.0|0.00',
    v.pct_complete::text || '|' || v.remaining_amount::numeric(12,2)::text);
  perform pg_temp.rec('9 the card''s own figure still shows the charge', '40.00', v.owed_amount::numeric(12,2)::text);
  update public.transactions set amount = 60 where id = charge;
  select (completed_at is not null)::text into t from public.goals where id = g;
  perform pg_temp.rec('9 editing that later charge doesn''t either', 'true', t);
  update public.transactions set description = 'Interest, renamed' where accountid = visa and description = 'Interest';
  select (completed_at is not null)::text into t from public.goals where id = g;
  perform pg_temp.rec('9 renaming an earlier row doesn''t re-assess it', 'true', t);

  -- 10 -----------------------------------------------------------------
  delete from public.transactions where transfer_group_id = p2;
  select * into v from public.v_goal_progress where goal_id = g;
  perform pg_temp.rec('10 deleting the payment that completed it reopens it', '<null>', coalesce(v.completed_at::text, '<null>'));
  perform pg_temp.rec('10 and to go is what the card owes', '1590.00', v.remaining_amount::numeric(12,2)::text);

  -- 11 -----------------------------------------------------------------
  insert into public.transactions (userid, accountid, amount, transaction_type, transaction_date, description, transfer_group_id)
  values (u, chk,  1590, 'Expense', current_date, 'Visa payoff, again', p3),
         (u, visa, 1590, 'Income',  current_date, 'Visa payoff, again', p3);
  select (completed_at is not null)::text into t from public.goals where id = g;
  perform pg_temp.rec('11 paying again completes it again', 'true', t);

  -- A new charge dated on the completion day (today), as an import adds.
  insert into public.transactions (userid, accountid, categoryid, amount, transaction_type, transaction_date, description)
  values (u, visa, cat, 25, 'Expense', current_date, 'Imported charge');
  select * into v from public.v_goal_progress where goal_id = g;
  perform pg_temp.rec('11 a new charge dated on the completion day reopens it, showing what''s to go', '<null>|false|25.00',
    coalesce(v.completed_at::text, '<null>') || '|' || v.is_paid_off::text || '|' || v.remaining_amount::numeric(12,2)::text);

  -- Pay all but a cent: still not paid off, so never 100%.
  insert into public.transactions (userid, accountid, amount, transaction_type, transaction_date, description, transfer_group_id)
  values (u, chk,  24.99, 'Expense', current_date, 'Almost', p6),
         (u, visa, 24.99, 'Income',  current_date, 'Almost', p6);
  select * into v from public.v_goal_progress where goal_id = g;
  perform pg_temp.rec('11 owing a cent reads 99.9%, not paid off', '99.9|false|0.01',
    v.pct_complete::text || '|' || v.is_paid_off::text || '|' || v.remaining_amount::numeric(12,2)::text);

  insert into public.transactions (userid, accountid, amount, transaction_type, transaction_date, description, transfer_group_id)
  values (u, chk,  0.01, 'Expense', current_date, 'The cent', p7),
         (u, visa, 0.01, 'Income',  current_date, 'The cent', p7);
  select (completed_at is not null)::text into t from public.goals where id = g;
  perform pg_temp.rec('11 paying the rest completes it again', 'true', t);

  -- 12 -----------------------------------------------------------------
  perform pg_temp.rec('12 unlinking a paid-off goal carries over the starting balance', '2000.00',
    public.unlink_goal_from_card(g)::numeric(12,2)::text);
  select * into v from public.v_goal_progress where goal_id = g;
  perform pg_temp.rec('12 manual again, still paid off', 'Manual|true|0.00|100.0',
    v.tracking_method || '|' || (v.completed_at is not null)::text || '|' || v.remaining_amount::numeric(12,2)::text || '|' || v.pct_complete::text);
  perform pg_temp.rec('12 target = history + carried over', '2200.00', v.target_amount::numeric(12,2)::text);
  select count(*) into n from public.goal_contributions where goalid = g and funding_method = 'carried_over';
  perform pg_temp.rec('12 one carried-over contribution', '1', n::text);

  -- 13 -----------------------------------------------------------------
  perform public.link_goal_to_card(g_loan, loan);
  insert into public.transactions (userid, accountid, amount, transaction_type, transaction_date, description, transfer_group_id)
  values (u, chk,  300, 'Expense', current_date, 'Loan payment', p4),
         (u, loan, 300, 'Income',  current_date, 'Loan payment', p4);
  select remaining_amount::numeric(12,2)::text into t from public.v_goal_progress where goal_id = g_loan;
  perform pg_temp.rec('13 (fixture) $700 to go while following', '700.00', t);
  perform pg_temp.rec('13 unlink carries over the $300', '300.00', public.unlink_goal_from_card(g_loan)::numeric(12,2)::text);
  select * into v from public.v_goal_progress where goal_id = g_loan;
  perform pg_temp.rec('13 to go unchanged after unlinking', '700.00|300.00|30.0',
    v.remaining_amount::numeric(12,2)::text || '|' || v.contributed_amount::numeric(12,2)::text || '|' || v.pct_complete::text);

  -- 14 -----------------------------------------------------------------
  perform public.link_goal_to_card(g_loan, loan);
  perform pg_temp.rec('14 a followed goal can''t change type in place', '23514',
    pg_temp.state_of(format('update public.goals set goal_type = %L where id = %L', 'Vacation', g_loan)));
  perform public.unlink_goal_from_card(g_loan);
  perform pg_temp.rec('14 unlinked first, it can', 'ok',
    pg_temp.state_of(format('update public.goals set goal_type = %L where id = %L', 'Vacation', g_loan)));

  -- 15 -----------------------------------------------------------------
  perform public.link_goal_to_card(g_arch, card2);
  insert into public.transactions (userid, accountid, amount, transaction_type, transaction_date, description, transfer_group_id)
  values (u, chk,   100, 'Expense', current_date, 'Card two payment', p5),
         (u, card2, 100, 'Income',  current_date, 'Card two payment', p5);
  update public.accounts set is_active = false where id = card2;
  select * into v from public.v_goal_progress where goal_id = g_arch;
  perform pg_temp.rec('15 archiving the card unlinks its goal, keeping to go', 'Manual|300.00|100.00',
    v.tracking_method || '|' || v.remaining_amount::numeric(12,2)::text || '|' || v.contributed_amount::numeric(12,2)::text);

  -- 16 -----------------------------------------------------------------
  perform pg_temp.unbecome();
  perform pg_temp.become(other);
  insert into public.accounts (id, userid, account_name, account_type, opening_balance, opening_date)
  values (o_card, other, 'Other card', 'Credit Card', -500, current_date - 60);
  insert into public.goals (id, userid, goal_name, goal_type, target_amount)
  values (o_goal, other, 'Other payoff', 'Debt Payoff', 500);
  perform pg_temp.rec('16 another user can''t link my goal', 'P0002',
    pg_temp.state_of(format('select public.link_goal_to_card(%L, %L)', g_arch, o_card)));
  perform pg_temp.rec('16 nor their goal to my card', 'P0002',
    pg_temp.state_of(format('select public.link_goal_to_card(%L, %L)', o_goal, loan)));
  select count(*) into n from public.v_goal_progress where goal_id in (g, g_loan, g_arch);
  perform pg_temp.rec('16 another user sees none of my goals', '0', n::text);
  perform pg_temp.unbecome();

  -- My followed goal, paid off, with completed_at cleared by the owner:
  -- the other user calling the sync on it must not write it.
  perform pg_temp.become(u);
  perform public.link_goal_to_card(g_arch, loan);
  insert into public.transactions (userid, accountid, amount, transaction_type, transaction_date, description, transfer_group_id)
  values (u, chk,  700, 'Expense', current_date, 'Loan payoff', p8),
         (u, loan, 700, 'Income',  current_date, 'Loan payoff', p8);
  perform pg_temp.unbecome();
  perform set_config('sorrel.goal_completion', 'on', true);
  update public.goals set completed_at = null where id = g_arch;
  perform set_config('sorrel.goal_completion', '', true);
  perform pg_temp.become(other);
  perform public.sync_card_goal_completion(g_arch, array[current_date], true);
  perform pg_temp.unbecome();
  select coalesce(completed_at::text, '<null>') into t from public.goals where id = g_arch;
  perform pg_temp.rec('16 another user''s sync call writes nothing to my goal', '<null>', t);
  perform pg_temp.become(u);
  perform public.sync_card_goal_completion(g_arch, array[current_date], true);
  perform pg_temp.unbecome();
  select (completed_at is not null)::text into t from public.goals where id = g_arch;
  perform pg_temp.rec('16 control: my own sync call completes it', 'true', t);
end
$$;

-- 17 -------------------------------------------------------------------
select pg_temp.rec('17 v_goal_progress ACL',
                   'postgres=arwdDxtm/postgres authenticated=rDxtm/postgres service_role=Dxtm/postgres',
                   (select array_to_string(relacl, ' ') from pg_class where oid = 'public.v_goal_progress'::regclass));
select pg_temp.rec('17 v_goal_progress is security_invoker', 'security_invoker=true',
                   (select array_to_string(reloptions, ',') from pg_class where oid = 'public.v_goal_progress'::regclass));
select pg_temp.rec('17 v_goal_monthly_holds ACL',
                   'postgres=arwdDxtm/postgres authenticated=rDxtm/postgres service_role=Dxtm/postgres',
                   (select array_to_string(relacl, ' ') from pg_class where oid = 'public.v_goal_monthly_holds'::regclass));
select pg_temp.rec('17 anon cannot read v_goal_progress', 'false',
                   has_table_privilege('anon', 'public.v_goal_progress', 'select')::text);

-- 18 -------------------------------------------------------------------
-- user_day() (redefined on user_time_zone() in migration 71) gives exactly
-- what migration 70's inline expression gave, for the zones only a written
-- row can produce: null, an unknown name, a wrong-case name, no settings
-- row at all -- and a real zone whose day differs from UTC's (the control:
-- a test where every case falls back to UTC would pass vacuously). Run as
-- the table owner; the transaction rolls back.
do $$
declare
  u     constant uuid := 'd9000000-0000-4000-8000-000000000001';
  other constant uuid := 'd9000000-0000-4000-8000-000000000002';
  at    constant timestamptz := '2026-11-16 12:00:00+00';
  c     record;
  v_new date;
  v_old date;
begin
  for c in
    select * from (values
      ('null timezone',          'null'),
      ('unknown zone name',      'Mars/Olympus'),
      ('wrong-case zone name',   'pacific/kiritimati'),
      ('real zone, UTC+14',      'Pacific/Kiritimati'),
      ('no settings row',        '<delete>')
    ) as t(label, zone)
  loop
    if c.zone = '<delete>' then
      delete from public.settings where userid = other;
    else
      update public.settings set timezone = nullif(c.zone, 'null') where userid = other;
    end if;

    v_new := public.user_day(other, at);
    v_old := (at at time zone coalesce(
                (select s.timezone
                   from public.settings s
                  where s.userid = other
                    and s.timezone in (select name from pg_catalog.pg_timezone_names)),
                'UTC'))::date;
    perform pg_temp.rec('18 user_day = 70''s expression: ' || c.label,
                        coalesce(v_old::text, '<null>'), coalesce(v_new::text, '<null>'));
  end loop;

  -- The control: the real zone moved the day (UTC's is the 16th).
  update public.settings set timezone = 'Pacific/Kiritimati' where userid = u;
  perform pg_temp.rec('18 control: a real zone moves the day', '2026-11-17', public.user_day(u, at)::text);
  perform pg_temp.rec('18 fallback: no settings row reads UTC', '2026-11-16', public.user_day(other, at)::text);
end
$$;

-- =====================================================================
-- Part B (migration 83): where the card stands
--
--  19  categories.role: new users get "Interest charges" (interest) and
--      "Service Charges/Fees" (fees), and no other role; a role on an
--      income category, an unknown role, and turning a role-holding
--      category into income are refused (23514).
--  20  The main card. $3,107 owed at the link (a $100 purchase a month
--      back and a $7 charge on the link day, recorded before linking).
--      The link is moved to noon on day L = today - 20 (owner, through
--      70's gate); starting_balance is untouched. After it:
--        payments  $550 = $200 hand transfer + $150 confirmed from a
--                  schedule + $120 "Turn into a transfer" + $80 a
--                  hand-logged card income joined by an import
--        charges   $311 = $300 groceries (no role) + $11 on day L,
--                  created after linked_at
--        interest  $45, fees $35 (by role)
--        advances  $60 (a transfer out of the card)
--        credits   $75 = $25 refund + $50 income on the card that isn't
--                  a transfer
--        remainder $70 = a $40 back-dated charge before L + the $100
--                  pre-link purchase edited to $130
--      Owes $3,003, and the identity holds. The $7 day-L charge recorded
--      before linked_at is in no line. Each line's drill-down rows
--      (card_goal_line_transactions) sum to the line.
--  21  A re-anchor after the link: the payment before the new balance
--      date leaves Payments; the remainder carries the new balance.
--  22  Balance above the start: meter 0%, owes - started = $310,
--      payments $190.
--  23  Paid off with no credit (owes $0) and with a $25 credit (owes
--      -$25): paid off, identity holds.
--  24  The identity for every followed goal of the user.
--  25  RLS: another user sees no line, no breakdown, no drill-down row
--      of my card.
--  26  The two views carry production's ACL and are security_invoker;
--      anon can't call the drill-down function.
-- =====================================================================
do $$
declare
  u       constant uuid := 'd9000000-0000-4000-8000-000000000001';
  other   constant uuid := 'd9000000-0000-4000-8000-000000000002';
  chk     constant uuid := 'd9000000-0000-4000-8000-000000000011';
  bv      constant uuid := 'd9000000-0000-4000-8000-000000000051';
  ra      constant uuid := 'd9000000-0000-4000-8000-000000000052';
  hi      constant uuid := 'd9000000-0000-4000-8000-000000000053';
  po1     constant uuid := 'd9000000-0000-4000-8000-000000000054';
  po2     constant uuid := 'd9000000-0000-4000-8000-000000000055';
  gb      constant uuid := 'd9000000-0000-4000-8000-000000000061';
  g_ra    constant uuid := 'd9000000-0000-4000-8000-000000000062';
  g_hi    constant uuid := 'd9000000-0000-4000-8000-000000000063';
  g_po1   constant uuid := 'd9000000-0000-4000-8000-000000000064';
  g_po2   constant uuid := 'd9000000-0000-4000-8000-000000000065';
  r1      constant uuid := 'd9000000-0000-4000-8000-000000000071';
  l_day   constant date := current_date - 20;
  l_at    constant timestamptz := (current_date - 20)::timestamp + interval '12 hours';
  groc    uuid;
  int_cat uuid;
  fee_cat uuid;
  ref_cat uuid;
  inc_cat uuid;
  pre1    uuid;
  same_b  uuid;
  same_a  uuid;
  src     uuid;
  card_in uuid;
  imp     uuid;
  v       record;
  t       text;
  n       bigint;
begin
  -- Section 18 left this user on a UTC+14 zone; the link day below is
  -- named in UTC, the session's day, as the header says.
  update public.settings set timezone = null where userid = u;
  perform pg_temp.become(u);

  select id into groc    from public.categories where userid = u and category_name = 'Groceries';
  select id into int_cat from public.categories where userid = u and category_name = 'Interest charges';
  select id into fee_cat from public.categories where userid = u and category_name = 'Service Charges/Fees';
  select id into ref_cat from public.categories where userid = u and category_name = 'Refunds & Reimbursements';
  select id into inc_cat from public.categories where userid = u and category_name = 'Other Income';

  -- 19 -----------------------------------------------------------------
  perform pg_temp.rec('19 a new user gets Interest charges (interest) and Service Charges/Fees (fees)',
    'Expense interest|Expense fees',
    (select category_type || ' ' || role from public.categories where id = int_cat) || '|' ||
    (select category_type || ' ' || role from public.categories where id = fee_cat));
  select count(*) into n from public.categories where userid = u and role is not null;
  perform pg_temp.rec('19 and no other category has a role', '2', n::text);
  perform pg_temp.rec('19 a role on an income category is refused', '23514',
    pg_temp.state_of(format('update public.categories set role = %L where id = %L', 'interest', inc_cat)));
  perform pg_temp.rec('19 an unknown role is refused', '23514',
    pg_temp.state_of(format('update public.categories set role = %L where id = %L', 'rent', groc)));
  perform pg_temp.rec('19 a role-holding category can''t become income', '23514',
    pg_temp.state_of(format('update public.categories set category_type = %L where id = %L', 'Income', int_cat)));

  -- 20 -----------------------------------------------------------------
  insert into public.accounts (id, userid, account_name, account_type, opening_balance, opening_date)
  values (bv,  u, 'DG breakdown Visa', 'Credit Card', -3000, current_date - 60),
         (ra,  u, 'DG re-anchor card', 'Credit Card', -800,  current_date - 60),
         (hi,  u, 'DG above card',     'Credit Card', -1000, current_date - 60),
         (po1, u, 'DG paid card',      'Credit Card', -500,  current_date - 60),
         (po2, u, 'DG credit card',    'Credit Card', -500,  current_date - 60);
  insert into public.goals (id, userid, goal_name, goal_type, target_amount)
  values (gb,    u, 'Breakdown payoff', 'Debt Payoff', 3000),
         (g_ra,  u, 'Re-anchor payoff', 'Debt Payoff', 800),
         (g_hi,  u, 'Above payoff',     'Debt Payoff', 1000),
         (g_po1, u, 'Paid payoff',      'Debt Payoff', 500),
         (g_po2, u, 'Credit payoff',    'Debt Payoff', 500);

  -- Before the link: a purchase a month back, and a charge on day L.
  insert into public.transactions (userid, accountid, categoryid, amount, transaction_type, transaction_date, description)
  values (u, bv, groc, 100, 'Expense', current_date - 30, 'Pre-link purchase')
  returning id into pre1;
  insert into public.transactions (userid, accountid, categoryid, amount, transaction_type, transaction_date, description)
  values (u, bv, groc, 7, 'Expense', l_day, 'Day L, before linking')
  returning id into same_b;

  perform public.link_goal_to_card(gb, bv);
  perform public.link_goal_to_card(g_ra, ra);
  perform public.link_goal_to_card(g_hi, hi);
  perform public.link_goal_to_card(g_po1, po1);
  perform public.link_goal_to_card(g_po2, po2);

  -- Owner: the link at noon on day L; the day-L charge recorded that
  -- morning. Every row inserted from here is created after linked_at.
  perform pg_temp.unbecome();
  perform set_config('sorrel.goal_link', 'on', true);
  update public.goals set linked_at = l_at where id in (gb, g_ra, g_hi, g_po1, g_po2);
  perform set_config('sorrel.goal_link', '', true);
  alter table public.transactions disable trigger trg_transactions_created_at;
  update public.transactions set created_at = l_at - interval '4 hours' where id = same_b;
  alter table public.transactions enable trigger trg_transactions_created_at;
  insert into public.recurring_transactions
    (id, userid, accountid, to_accountid, description, amount, frequency, next_run_date, start_date, next_due_date)
  values (r1, u, chk, bv, 'Visa autopay', 150, 'Monthly', current_date + 10, current_date - 15, current_date + 10);
  perform pg_temp.become(u);

  select starting_balance::text into t from public.goals where id = gb;
  perform pg_temp.rec('20 (fixture) started at $3,107, recorded once', '3107.00', t);

  -- On day L after linked_at: a charge (created now, so after noon).
  insert into public.transactions (userid, accountid, categoryid, amount, transaction_type, transaction_date, description)
  values (u, bv, groc, 11, 'Expense', l_day, 'Day L, after linking')
  returning id into same_a;

  -- Payments: by hand, confirmed from a schedule, turned into a
  -- transfer, and joined by an import.
  insert into public.transactions (userid, accountid, amount, transaction_type, transaction_date, description, transfer_group_id)
  values (u, chk, 200, 'Expense', current_date - 15, 'Visa payment', 'd9000000-0000-4000-8000-0000000000a1'),
         (u, bv,  200, 'Income',  current_date - 15, 'Visa payment', 'd9000000-0000-4000-8000-0000000000a1');
  insert into public.transactions (userid, accountid, amount, transaction_type, transaction_date, description, transfer_group_id, recurringid)
  values (u, chk, 150, 'Expense', current_date - 14, 'Visa autopay', 'd9000000-0000-4000-8000-0000000000a2', r1),
         (u, bv,  150, 'Income',  current_date - 14, 'Visa autopay', 'd9000000-0000-4000-8000-0000000000a2', r1);
  insert into public.transactions (userid, accountid, categoryid, amount, transaction_type, transaction_date, description)
  values (u, chk, groc, 120, 'Expense', current_date - 13, 'ONLINE PMT VISA')
  returning id into src;
  perform public.make_transfer(src, bv);
  insert into public.transactions (userid, accountid, categoryid, amount, transaction_type, transaction_date, description)
  values (u, bv, inc_cat, 80, 'Income', current_date - 12, 'Visa payment by hand')
  returning id into card_in;
  select out_import_id into imp
    from public.import_transactions(chk,
      jsonb_build_array(jsonb_build_object('row', 2, 'date', (current_date - 11)::text, 'cents', 8000,
        'type', 'Expense', 'description', 'AUTOPAY PAYMENT VISA',
        'transfer', jsonb_build_object('other_accountid', bv, 'pair_with', card_in))),
      null, null);
  perform pg_temp.rec('20 (fixture) the import joined the hand-logged card income', 'true',
    (select (transfer_group_id is not null)::text from public.transactions where id = card_in));

  -- Charges, interest, fees, credits, a cash advance.
  insert into public.transactions (userid, accountid, categoryid, amount, transaction_type, transaction_date, description)
  values (u, bv, groc,    300, 'Expense', current_date - 11, 'Groceries on the card'),
         (u, bv, int_cat,  45, 'Expense', current_date - 10, 'Interest charge'),
         (u, bv, fee_cat,  35, 'Expense', current_date - 10, 'Late fee'),
         (u, bv, ref_cat,  25, 'Income',  current_date - 9,  'Merchant refund'),
         (u, bv, inc_cat,  50, 'Income',  current_date - 9,  'Payment logged as income');
  insert into public.transactions (userid, accountid, amount, transaction_type, transaction_date, description, transfer_group_id)
  values (u, bv,  60, 'Expense', current_date - 8, 'Cash advance', 'd9000000-0000-4000-8000-0000000000a3'),
         (u, chk, 60, 'Income',  current_date - 8, 'Cash advance', 'd9000000-0000-4000-8000-0000000000a3');

  -- Before the link, entered now: a back-dated charge, and an edit.
  insert into public.transactions (userid, accountid, categoryid, amount, transaction_type, transaction_date, description)
  values (u, bv, groc, 40, 'Expense', current_date - 25, 'Back-dated before the link');
  update public.transactions set amount = 130 where id = pre1;

  select * into v from public.v_card_goal_breakdown where goal_id = gb;
  perform pg_temp.rec('20 started, link day', '3107.00|' || l_day::text,
    v.started_at::numeric(12,2)::text || '|' || v.link_day::text);
  perform pg_temp.rec('20 payments: transfer, schedule, turned into, import-joined', '550.00', v.payments::numeric(12,2)::text);
  perform pg_temp.rec('20 new charges: a purchase with no role, and day L after linked_at', '311.00', v.charges::numeric(12,2)::text);
  perform pg_temp.rec('20 interest and fees by role', '45.00|35.00',
    v.interest::numeric(12,2)::text || '|' || v.fees::numeric(12,2)::text);
  perform pg_temp.rec('20 cash advance', '60.00', v.advances::numeric(12,2)::text);
  perform pg_temp.rec('20 credits: a refund and income that isn''t a transfer', '75.00', v.credits::numeric(12,2)::text);
  perform pg_temp.rec('20 remainder: the back-dated row and the pre-link edit', '70.00', v.remainder::numeric(12,2)::text);
  perform pg_temp.rec('20 owes now = the card''s balance = v_goal_progress', '3003.00|3003.00|3003.00',
    v.owes_now::numeric(12,2)::text || '|' ||
    (select (-balance)::numeric(12,2)::text from public.v_account_balances where account_id = bv) || '|' ||
    (select owed_amount::numeric(12,2)::text from public.v_goal_progress where goal_id = gb));
  perform pg_temp.rec('20 the identity', v.owes_now::numeric(12,2)::text,
    (v.started_at - v.payments + v.charges + v.interest + v.fees + v.advances - v.credits + v.remainder)::numeric(12,2)::text);
  perform pg_temp.rec('20 the roles are there to show', 'true|true',
    v.has_interest_category::text || '|' || v.has_fees_category::text);
  select string_agg(line, ',' order by line) into t from public.v_card_goal_lines where transaction_id in (same_b, same_a);
  perform pg_temp.rec('20 day L: only the row created after linked_at is a line', 'charges', t);
  select count(*) into n from public.v_card_goal_lines where goal_id = gb and transaction_id = pre1;
  perform pg_temp.rec('20 the edited pre-link row is in no line', '0', n::text);

  -- Each line's drill-down sums to it, and lists only the card's rows.
  select count(*) into n
    from (values ('payments', v.payments), ('charges', v.charges), ('interest', v.interest),
                 ('fees', v.fees), ('advances', v.advances), ('credits', v.credits)) x(line, figure)
   where coalesce((select sum(amount) from public.card_goal_line_transactions(gb, x.line)), 0) <> x.figure;
  perform pg_temp.rec('20 every line''s drill-down sums to the line', '0', n::text);
  select count(*) || '|' || count(*) filter (where accountid <> bv) into t
    from public.card_goal_line_transactions(gb, 'payments');
  perform pg_temp.rec('20 payments drill-down: four rows, all on the card', '4|0', t);
  select count(*) into n from public.card_goal_line_transactions(gb, 'nonsense');
  perform pg_temp.rec('20 an unknown line lists nothing', '0', n::text);

  -- 21 -----------------------------------------------------------------
  insert into public.transactions (userid, accountid, amount, transaction_type, transaction_date, description, transfer_group_id)
  values (u, chk, 100, 'Expense', current_date - 5, 'Re-anchor card payment', 'd9000000-0000-4000-8000-0000000000a4'),
         (u, ra,  100, 'Income',  current_date - 5, 'Re-anchor card payment', 'd9000000-0000-4000-8000-0000000000a4');
  select payments::numeric(12,2)::text || '|' || remainder::numeric(12,2)::text into t
    from public.v_card_goal_breakdown where goal_id = g_ra;
  perform pg_temp.rec('21 (fixture) a payment after the link', '100.00|0.00', t);
  -- "The card owes $650 as of two days ago."
  update public.accounts set opening_balance = -650, opening_date = current_date - 2 where id = ra;
  insert into public.transactions (userid, accountid, categoryid, amount, transaction_type, transaction_date, description)
  values (u, ra, groc, 20, 'Expense', current_date - 1, 'After the new balance');
  select * into v from public.v_card_goal_breakdown where goal_id = g_ra;
  perform pg_temp.rec('21 re-anchored: the earlier payment leaves Payments; the new balance is in the remainder',
    '0.00|20.00|-150.00|670.00',
    v.payments::numeric(12,2)::text || '|' || v.charges::numeric(12,2)::text || '|' ||
    v.remainder::numeric(12,2)::text || '|' || v.owes_now::numeric(12,2)::text);

  -- 22 -----------------------------------------------------------------
  insert into public.transactions (userid, accountid, categoryid, amount, transaction_type, transaction_date, description)
  values (u, hi, groc, 500, 'Expense', current_date - 3, 'Big purchase');
  insert into public.transactions (userid, accountid, amount, transaction_type, transaction_date, description, transfer_group_id)
  values (u, chk, 190, 'Expense', current_date - 2, 'Above card payment', 'd9000000-0000-4000-8000-0000000000a5'),
         (u, hi,  190, 'Income',  current_date - 2, 'Above card payment', 'd9000000-0000-4000-8000-0000000000a5');
  select * into v from public.v_card_goal_breakdown where goal_id = g_hi;
  perform pg_temp.rec('22 above the start: added since the start, payments, remainder', '310.00|190.00|0.00',
    v.added_since_start::numeric(12,2)::text || '|' || v.payments::numeric(12,2)::text || '|' ||
    v.remainder::numeric(12,2)::text);
  perform pg_temp.rec('22 the meter rests at 0%', '0.0',
    (select pct_complete::text from public.v_goal_progress where goal_id = g_hi));

  -- 23 -----------------------------------------------------------------
  insert into public.transactions (userid, accountid, amount, transaction_type, transaction_date, description, transfer_group_id)
  values (u, chk, 500, 'Expense', current_date - 1, 'Paid card payoff', 'd9000000-0000-4000-8000-0000000000a6'),
         (u, po1, 500, 'Income',  current_date - 1, 'Paid card payoff', 'd9000000-0000-4000-8000-0000000000a6'),
         (u, chk, 525, 'Expense', current_date - 1, 'Credit card overpay', 'd9000000-0000-4000-8000-0000000000a7'),
         (u, po2, 525, 'Income',  current_date - 1, 'Credit card overpay', 'd9000000-0000-4000-8000-0000000000a7');
  select b.owes_now::numeric(12,2)::text || '|' || b.payments::numeric(12,2)::text || '|' || b.remainder::numeric(12,2)::text
         || '|' || p.is_paid_off::text || '|' || p.pct_complete::text
    into t
    from public.v_card_goal_breakdown b join public.v_goal_progress p on p.goal_id = b.goal_id
   where b.goal_id = g_po1;
  perform pg_temp.rec('23 paid off, no credit', '0.00|500.00|0.00|true|100.0', t);
  perform pg_temp.rec('23 below the start, nothing is added', '0.00',
    (select added_since_start::numeric(12,2)::text from public.v_card_goal_breakdown where goal_id = g_po2));
  select b.owes_now::numeric(12,2)::text || '|' || b.payments::numeric(12,2)::text || '|' || b.remainder::numeric(12,2)::text
         || '|' || p.is_paid_off::text || '|' || p.pct_complete::text
    into t
    from public.v_card_goal_breakdown b join public.v_goal_progress p on p.goal_id = b.goal_id
   where b.goal_id = g_po2;
  perform pg_temp.rec('23 paid off with a $25 credit', '-25.00|525.00|0.00|true|100.0', t);

  -- 24 -----------------------------------------------------------------
  select count(*) || '|' || count(*) filter (
           where started_at - payments + charges + interest + fees + advances - credits + remainder <> owes_now)
    into t
    from public.v_card_goal_breakdown where userid = u;
  perform pg_temp.rec('24 the identity holds for every followed goal (6: five here, one from 16)', '6|0', t);

  -- 25 -----------------------------------------------------------------
  perform pg_temp.unbecome();
  perform pg_temp.become(other);
  select (select count(*) from public.v_card_goal_lines where goal_id = gb) || '|' ||
         (select count(*) from public.v_card_goal_breakdown where goal_id = gb) || '|' ||
         (select count(*) from public.card_goal_line_transactions(gb, 'payments'))
    into t;
  perform pg_temp.rec('25 another user sees no line, breakdown or drill-down row of my card', '0|0|0', t);
  perform pg_temp.unbecome();
end
$$;

-- 26 -------------------------------------------------------------------
select pg_temp.rec('26 v_card_goal_lines ACL',
                   'postgres=arwdDxtm/postgres authenticated=rDxtm/postgres service_role=Dxtm/postgres',
                   (select array_to_string(relacl, ' ') from pg_class where oid = 'public.v_card_goal_lines'::regclass));
select pg_temp.rec('26 v_card_goal_breakdown ACL',
                   'postgres=arwdDxtm/postgres authenticated=rDxtm/postgres service_role=Dxtm/postgres',
                   (select array_to_string(relacl, ' ') from pg_class where oid = 'public.v_card_goal_breakdown'::regclass));
select pg_temp.rec('26 both views are security_invoker', 'security_invoker=true|security_invoker=true',
                   (select array_to_string(reloptions, ',') from pg_class where oid = 'public.v_card_goal_lines'::regclass)
                   || '|' ||
                   (select array_to_string(reloptions, ',') from pg_class where oid = 'public.v_card_goal_breakdown'::regclass));
select pg_temp.rec('26 anon can''t call the drill-down; authenticated can', 'false|true',
                   has_function_privilege('anon', 'public.card_goal_line_transactions(uuid,text)', 'execute')::text || '|' ||
                   has_function_privilege('authenticated', 'public.card_goal_line_transactions(uuid,text)', 'execute')::text);

-- The summary is the LAST row (CLAUDE.md, ruling 12 of
-- docs/Goals-and-Import.md): ALL PASS only when every row is true AND all
-- 93 are present (section 18's loop records five). A run that errors
-- part-way returns no rows at all.
with tally as (
  select count(*) as total, count(*) filter (where not pass) as failed from dg_results
)
select check_ as check, expected, actual, pass
  from (select seq, check_, expected, actual, pass
          from dg_results
        union all
        select 2147483647, 'SUMMARY', 'ALL PASS (93 rows, 0 false)',
               t.total || ' rows, ' || t.failed || ' false -- '
                 || case when t.failed = 0 and t.total = 93 then 'ALL PASS' else 'NOT PASSED' end,
               t.failed = 0 and t.total = 93
          from tally t) x
 order by seq;

rollback;
