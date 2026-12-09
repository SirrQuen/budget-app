-- =====================================================================
-- Billing Build B test (migration 90, docs/Payments.md section 3)
--
--   npx supabase db query --remote=tztbebdzlezlhvsbylsf -f docs/billing-build-b-test.sql
--
-- It writes, then rolls back, so it isn't --read-only and the CLI asks
-- for confirmation: Matt runs it. Self-cleaning: throwaway users, one
-- transaction, ROLLBACK. Cleanup check (must be 0):
--   select count(*) from auth.users where email like 'bb-test-%@example.invalid';
--
-- The database half of the Founding 50 and referrals: what the webhook's
-- functions store and decide. Stripe itself -- the schedule's phases, the
-- free months, cancel and undo -- is verified on test clocks
-- (docs/Payments.md section 13, "Build B verification").
--
-- billing_launch.live_at is set to yesterday inside the transaction and
-- rolls back with everything else. Founding 50 places are taken from the
-- free ones, inside the transaction.
--
--   1  The founding offer: not_live, not_member, eligible, window_closed,
--      subscribed, claimed
--   2  The claim: once per user ever, a retried event gets the same
--      schedule, a failed schedule gives the claim back, a subscription
--      event that arrives first is linked
--   3  Founding payments: counted from paid discounted invoices, a
--      duplicate invoice.paid counted once
--   4  Forfeit on the subscription's end; a cancel and resubscribe gets
--      no founding price, and no second claim
--   5  The friend's code at signup: kept only after launch and only for
--      a Founding 50 member's code, normalised
--   6  Referrals: the 3rd paid invoice qualifies ($0 invoices don't
--      count); 2 months each for the first, 1 for the second, none for
--      the third; a duplicate invoice.paid gives no second reward; a
--      cancel after 2 paid invoices, a failed payment, or a referrer
--      without an active subscription disqualifies
--   7  A reward is recorded applied once, its email once; a person with
--      no live subscription has theirs dropped
--   8  billing_status(): founding payments and referral months
--   9  RLS: each person reads only their own; nobody writes; the webhook
--      functions are service_role only
--  10  Emails: the founding enrollment email once, the discount-ending
--      email 14 days ahead and once, both re-checked at send time
--
-- The last row is the SUMMARY: ALL PASS only when every row is true and
-- all 94 checks are present (CLAUDE.md). No summary row is not a pass.
-- =====================================================================

begin;

set local timezone = 'UTC';

create temp table bb_results (
  seq      serial primary key,
  check_   text not null,
  expected text not null,
  actual   text not null,
  pass     boolean not null
);

create function pg_temp.rec(p_check text, p_expected text, p_actual text) returns void
language sql as $$
  insert into bb_results (check_, expected, actual, pass)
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

-- A throwaway user created p_days_ago days ago, with an optional friend's code.
create function pg_temp.mk_user(p_tag text, p_days_ago int, p_code text default null) returns uuid
language plpgsql as $$
declare v uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email,
                          raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values (v, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          'bb-test-' || p_tag || '@example.invalid', '{}'::jsonb,
          jsonb_build_object('first_name', 'BB', 'last_name', p_tag)
            || case when p_code is null then '{}'::jsonb else jsonb_build_object('referral_code', p_code) end,
          now() - make_interval(days => p_days_ago), now());
  return v;
end
$$;

-- A Founding 50 place, the lowest free one.
create function pg_temp.make_founding(p_user uuid) returns void language sql as $$
  insert into public.founding_members (userid, place)
  select p_user, min(g) from generate_series(1, 50) g
   where g not in (select place from public.founding_members)
$$;

create function pg_temp.code_of(p_user uuid) returns text language sql as $$
  select invite_code from public.profiles where id = p_user
$$;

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
create function pg_temp.sync(p_user uuid, p_sub text, p_status text,
                             p_cancel_at timestamptz default null, p_ended timestamptz default null)
returns text language sql as $$
  select public.billing_sync_subscription(
    p_user, 'cus_' || substr(p_sub, 5), p_sub, p_status, 'monthly', 6.99,
    case when p_status = 'trialing' then now() + interval '90 days' end,
    now() + interval '30 days', false, p_cancel_at,
    case when p_status = 'canceled' then p_ended end, p_ended, clock_timestamp())
$$;

-- invoice.paid as the webhook sends it: the event, then the invoice.
create function pg_temp.paid(p_sub text, p_invoice text, p_amount numeric, p_discounted boolean default false)
returns jsonb language plpgsql as $$
begin
  perform public.billing_invoice_event(p_sub, true, clock_timestamp(), p_amount, now());
  return public.billing_invoice_paid(p_invoice, p_sub, p_amount, p_discounted, now());
end
$$;

create function pg_temp.referral(p_user uuid) returns text language sql as $$
  select coalesce((select status || coalesce(':' || rank || ':' || reward_months, '')
                     from public.referrals where referred_userid = p_user), 'none')
$$;

create function pg_temp.rewards(p_user uuid) returns text language sql as $$
  select count(*)::text from public.referral_rewards w
    join public.referrals r on r.id = w.referral_id
   where r.referred_userid = p_user
$$;

create function pg_temp.emails(p_user uuid, p_kind text) returns text language sql as $$
  select count(*)::text from public.billing_emails where userid = p_user and kind = p_kind
$$;

update public.billing_launch set live_at = now() - interval '1 day' where id;

-- Founding 50 members, all from before launch.
create temp table u as
select pg_temp.mk_user('f1', 40) as f1,   -- claims monthly; later the referrer
       pg_temp.mk_user('f2', 40) as f2,   -- subscribes to a regular plan first
       pg_temp.mk_user('f3', 40) as f3,   -- the subscription event arrives first
       pg_temp.mk_user('f4', 40) as f4,   -- referrer with no subscription
       pg_temp.mk_user('f5', 40) as f5,   -- abandons, then is eligible again
       pg_temp.mk_user('n1', 40) as n1;   -- not a member
select pg_temp.make_founding(f1) from u;
select pg_temp.make_founding(f2) from u;
select pg_temp.make_founding(f3) from u;
select pg_temp.make_founding(f4) from u;
select pg_temp.make_founding(f5) from u;


-- 1 ----------------------------------------------------------------- offer
select pg_temp.rec('1.1 a Founding 50 member in the window is eligible', 'eligible',
  public.billing_founding_offer(f1, now())) from u;
select pg_temp.rec('1.2 not a member', 'not_member',
  public.billing_founding_offer(n1, now())) from u;
select pg_temp.rec('1.3 the claim window: 30 days after live_at', 'window_closed',
  public.billing_founding_offer(f1, (select live_at from public.billing_launch where id) + interval '30 days')) from u;
select pg_temp.rec('1.4 one second inside the window is still eligible', 'eligible',
  public.billing_founding_offer(f1, (select live_at from public.billing_launch where id) + interval '30 days' - interval '1 second')) from u;
select pg_temp.rec('1.5 before live_at: not_live', 'not_live',
  public.billing_founding_offer(f1, (select live_at from public.billing_launch where id) - interval '1 second')) from u;
select pg_temp.sync(f2, 'sub_bbf2reg', 'active') from u;
select pg_temp.rec('1.6 already on a regular plan: subscribed', 'subscribed',
  public.billing_founding_offer(f2, now())) from u;
select pg_temp.rec('1.7 subscribed is refused at the claim too', 'subscribed',
  public.billing_founding_begin(f2, 'cs_bbf2', 'monthly', now())) from u;


-- 2 ----------------------------------------------------------------- claim
select pg_temp.rec('2.1 the first claim', 'new',
  public.billing_founding_begin(f1, 'cs_bbf1', 'monthly', now())) from u;
select pg_temp.rec('2.2 a retried event, before the schedule exists', 'same',
  public.billing_founding_begin(f1, 'cs_bbf1', 'monthly', now())) from u;
select pg_temp.rec('2.3 a second checkout can''t claim again', 'claimed',
  public.billing_founding_begin(f1, 'cs_bbf1second', 'monthly', now())) from u;
select pg_temp.rec('2.4 the schedule recorded', 'claimed',
  public.billing_founding_claimed(f1, 'cs_bbf1', 'sub_bbf1', 'sub_sched_bbf1')) from u;
select pg_temp.rec('2.5 a retried event gets the same schedule', 'same:sub_sched_bbf1',
  public.billing_founding_begin(f1, 'cs_bbf1', 'monthly', now())) from u;
select pg_temp.rec('2.6 a claim with a subscription is never given back', 'kept',
  public.billing_founding_abandon(f1, 'cs_bbf1')) from u;
select pg_temp.rec('2.7 the offer now: claimed', 'claimed',
  public.billing_founding_offer(f1, now())) from u;
select pg_temp.sync(f1, 'sub_bbf1', 'trialing') from u;
select pg_temp.rec('2.8 the subscription is marked founding', 'true',
  (select founding::text from public.subscriptions where stripe_subscription_id = 'sub_bbf1'));
select pg_temp.rec('2.9 the claim: monthly, 6 founding payments', 'monthly:6',
  (select plan || ':' || discount_payments from public.founding_claims c, u where c.userid = u.f1));

select pg_temp.rec('2.10 annual claim: 1 founding payment', 'new',
  public.billing_founding_begin(f3, 'cs_bbf3', 'annual', now())) from u;
select pg_temp.sync(f3, 'sub_bbf3', 'trialing') from u;
select pg_temp.rec('2.11 a subscription event before the claim recorded it: linked', 'true',
  (select founding::text from public.subscriptions where stripe_subscription_id = 'sub_bbf3'));
select pg_temp.rec('2.12 then the claim records it', 'claimed',
  public.billing_founding_claimed(f3, 'cs_bbf3', 'sub_bbf3', 'sub_sched_bbf3')) from u;
select pg_temp.rec('2.13 annual: 1 founding payment', '1',
  (select discount_payments::text from public.founding_claims c, u where c.userid = u.f3));

select pg_temp.rec('2.14 a claim whose schedule failed', 'new',
  public.billing_founding_begin(f5, 'cs_bbf5', 'monthly', now())) from u;
select pg_temp.rec('2.15 is given back', 'abandoned',
  public.billing_founding_abandon(f5, 'cs_bbf5')) from u;
select pg_temp.rec('2.16 and the offer is open again', 'eligible',
  public.billing_founding_offer(f5, now())) from u;


-- 3 ------------------------------------------------------- founding payments
select pg_temp.rec('3.1 before any payment: 6 left', '6',
  public.billing_discount_remaining('sub_bbf1')::text);
select pg_temp.sync(f1, 'sub_bbf1', 'active') from u;
select pg_temp.rec('3.2 the first founding payment is recorded', 'recorded',
  pg_temp.paid('sub_bbf1', 'in_bbf1a', 3.49, true) ->> 'status');
select pg_temp.rec('3.3 5 left', '5',
  (select discount_payments_remaining::text from public.subscriptions where stripe_subscription_id = 'sub_bbf1'));
select pg_temp.rec('3.4 the same invoice.paid again: a repeat', 'repeat',
  pg_temp.paid('sub_bbf1', 'in_bbf1a', 3.49, true) ->> 'status');
select pg_temp.rec('3.5 still 5 left', '5',
  public.billing_discount_remaining('sub_bbf1')::text);
select pg_temp.rec('3.6 a $0 invoice (a reward''s transition) uses none', 'recorded',
  pg_temp.paid('sub_bbf1', 'in_bbf1zero', 0, true) ->> 'status');
select pg_temp.rec('3.7 still 5 left', '5',
  public.billing_discount_remaining('sub_bbf1')::text);
select pg_temp.rec('3.8 a regular subscription has no founding count', '<null>',
  coalesce(public.billing_discount_remaining('sub_bbf2reg')::text, '<null>'));


-- 4 ---------------------------------------------------------------- forfeit
select pg_temp.sync(f1, 'sub_bbf1', 'canceled', null, now()) from u;
select pg_temp.rec('4.1 the founding subscription ended: forfeited', 'true',
  (select (forfeited_at is not null)::text from public.subscriptions where stripe_subscription_id = 'sub_bbf1'));
select pg_temp.rec('4.2 the claim too', 'true',
  (select (forfeited_at is not null)::text from public.founding_claims c, u where c.userid = u.f1));
select pg_temp.rec('4.3 no founding payments left', '0',
  public.billing_discount_remaining('sub_bbf1')::text);
select pg_temp.rec('4.4 the offer never comes back', 'claimed',
  public.billing_founding_offer(f1, now())) from u;
select pg_temp.rec('4.5 a new founding checkout is refused', 'claimed',
  public.billing_founding_begin(f1, 'cs_bbf1again', 'monthly', now())) from u;
select pg_temp.sync(f1, 'sub_bbf1new', 'trialing') from u;
select pg_temp.rec('4.6 the resubscription is a regular one', 'false',
  (select founding::text from public.subscriptions where stripe_subscription_id = 'sub_bbf1new'));
select pg_temp.rec('4.7 the forfeit isn''t undone by a late event', 'true',
  (select (c.forfeited_at is not null)::text from public.founding_claims c, u where c.userid = u.f1));
select pg_temp.sync(f1, 'sub_bbf1new', 'active') from u;


-- 5 -------------------------------------------------------- the friend's code
alter table u add column r1 uuid, add column r2 uuid, add column r3 uuid, add column r4 uuid,
              add column r5 uuid, add column r6 uuid, add column r7 uuid, add column x1 uuid;
update u set r1 = pg_temp.mk_user('r1', 0, pg_temp.code_of(f1));
update u set r2 = pg_temp.mk_user('r2', 0, '  ' || lower(pg_temp.code_of(f1)) || ' ');
update u set r3 = pg_temp.mk_user('r3', 0, pg_temp.code_of(f1));
update u set r4 = pg_temp.mk_user('r4', 0, pg_temp.code_of(f1));
update u set r5 = pg_temp.mk_user('r5', 0, pg_temp.code_of(n1));
update u set r6 = pg_temp.mk_user('r6', 0, pg_temp.code_of(f1));
update u set r7 = pg_temp.mk_user('r7', 0, pg_temp.code_of(f4));
update public.billing_launch set live_at = null where id;
update u set x1 = pg_temp.mk_user('x1', 0, pg_temp.code_of(f1));
update public.billing_launch set live_at = now() - interval '1 day' where id;

select pg_temp.rec('5.1 a Founding 50 member''s code after launch: a referral', 'pending', pg_temp.referral(r1)) from u;
select pg_temp.rec('5.2 typed in lower case with spaces: the same code', 'pending', pg_temp.referral(r2)) from u;
select pg_temp.rec('5.3 the referrer is the code''s owner', 'true',
  (select (referrer_userid = u.f1)::text from public.referrals r, u where r.referred_userid = u.r2));
select pg_temp.rec('5.4 a code that isn''t a member''s: ignored', 'none', pg_temp.referral(r5)) from u;
select pg_temp.rec('5.5 before launch: ignored', 'none', pg_temp.referral(x1)) from u;
select pg_temp.rec('5.6 the signup itself always succeeds', 'true',
  (select (count(*) = 2)::text from public.profiles p, u where p.id in (u.r5, u.x1)));


-- 6 -------------------------------------------------------------- referrals
-- R1: three paid months.
select pg_temp.sync(r1, 'sub_bbr1', 'active') from u;
select pg_temp.paid('sub_bbr1', 'in_bbr1a', 6.99);
select pg_temp.paid('sub_bbr1', 'in_bbr1b', 6.99);
select pg_temp.rec('6.1 after 2 paid invoices: still pending, nothing to apply', 'pending:0',
  (select pg_temp.referral(r1) || ':' || pg_temp.rewards(r1) from u));
create temp table r1_third as select pg_temp.paid('sub_bbr1', 'in_bbr1c', 6.99) as j;
select pg_temp.rec('6.2 the third: qualified, first, 2 months', 'qualified:1:2', pg_temp.referral(r1)) from u;
select pg_temp.rec('6.3 two rewards to apply, 2 months each', '2:4',
  (select jsonb_array_length(j -> 'rewards') || ':' ||
          (select sum((x ->> 'months')::int) from jsonb_array_elements(j -> 'rewards') x) from r1_third));
select pg_temp.rec('6.4 the referrer''s goes to their live subscription', 'sub_bbf1new',
  (select x ->> 'subscription' from r1_third, jsonb_array_elements(j -> 'rewards') x where x ->> 'role' = 'referrer'));
select pg_temp.rec('6.5 the same invoice.paid again: a repeat', 'repeat',
  pg_temp.paid('sub_bbr1', 'in_bbr1c', 6.99) ->> 'status');
select pg_temp.rec('6.6 no second reward recorded', '2', pg_temp.rewards(r1)) from u;
select pg_temp.paid('sub_bbr1', 'in_bbr1d', 6.99);
select pg_temp.rec('6.7 a fourth paid invoice decides nothing again', 'qualified:1:2', pg_temp.referral(r1)) from u;
select pg_temp.rec('6.8 still two rewards', '2', pg_temp.rewards(r1)) from u;

-- R2: a $0 invoice first, then three paid.
select pg_temp.sync(r2, 'sub_bbr2', 'active') from u;
select pg_temp.paid('sub_bbr2', 'in_bbr2zero', 0);
select pg_temp.paid('sub_bbr2', 'in_bbr2a', 6.99);
select pg_temp.paid('sub_bbr2', 'in_bbr2b', 6.99);
select pg_temp.rec('6.9 a $0 invoice doesn''t count: still pending after 2 paid', 'pending', pg_temp.referral(r2)) from u;
select pg_temp.paid('sub_bbr2', 'in_bbr2c', 6.99);
select pg_temp.rec('6.10 the second referral: 1 month each', 'qualified:2:1', pg_temp.referral(r2)) from u;
select pg_temp.rec('6.11 two rewards, 1 month each', '2:2',
  (select count(*) || ':' || sum(months) from public.referral_rewards w join public.referrals r on r.id = w.referral_id, u
    where r.referred_userid = u.r2));

-- R3: the third referral.
select pg_temp.sync(r3, 'sub_bbr3', 'active') from u;
select pg_temp.paid('sub_bbr3', 'in_bbr3a', 6.99);
select pg_temp.paid('sub_bbr3', 'in_bbr3b', 6.99);
create temp table r3_third as select pg_temp.paid('sub_bbr3', 'in_bbr3c', 6.99) as j;
select pg_temp.rec('6.12 the third referral qualifies with no reward', 'qualified:3:0:0',
  (select pg_temp.referral(r3) || ':' || (select jsonb_array_length(j -> 'rewards') from r3_third) from u));
select pg_temp.rec('6.13 no rewards recorded for it', '0', pg_temp.rewards(r3)) from u;

-- R4: cancels after 2 paid invoices.
select pg_temp.sync(r4, 'sub_bbr4', 'active') from u;
select pg_temp.paid('sub_bbr4', 'in_bbr4a', 6.99);
select pg_temp.paid('sub_bbr4', 'in_bbr4b', 6.99);
select pg_temp.sync(r4, 'sub_bbr4', 'canceled', null, now()) from u;
select pg_temp.rec('6.14 cancelled after 2 paid: disqualified', 'disqualified', pg_temp.referral(r4)) from u;
select pg_temp.rec('6.15 no reward', '0', pg_temp.rewards(r4)) from u;

-- R6: a failed payment after 1 paid.
select pg_temp.sync(r6, 'sub_bbr6', 'active') from u;
select pg_temp.paid('sub_bbr6', 'in_bbr6a', 6.99);
select public.billing_invoice_event('sub_bbr6', false, clock_timestamp(), 6.99, now());
select pg_temp.rec('6.16 a failed payment: disqualified, not consecutive', 'disqualified', pg_temp.referral(r6)) from u;
select pg_temp.paid('sub_bbr6', 'in_bbr6b', 6.99);
select pg_temp.paid('sub_bbr6', 'in_bbr6c', 6.99);
select pg_temp.rec('6.17 later paid invoices don''t bring it back', 'disqualified:0',
  (select pg_temp.referral(r6) || ':' || pg_temp.rewards(r6) from u));

-- R7: the referrer (F4) has no subscription.
select pg_temp.sync(r7, 'sub_bbr7', 'active') from u;
select pg_temp.paid('sub_bbr7', 'in_bbr7a', 6.99);
select pg_temp.paid('sub_bbr7', 'in_bbr7b', 6.99);
select pg_temp.paid('sub_bbr7', 'in_bbr7c', 6.99);
select pg_temp.rec('6.18 both must be active: a referrer without a subscription', 'disqualified', pg_temp.referral(r7)) from u;
select pg_temp.rec('6.19 with the reason', 'the referrer had no active subscription at the third paid invoice',
  (select reason from public.referrals r, u where r.referred_userid = u.r7));


-- 7 ---------------------------------------------------------------- rewards
create temp table w1 as
select w.id, w.role, w.userid from public.referral_rewards w join public.referrals r on r.id = w.referral_id, u
 where r.referred_userid = u.r1;
select pg_temp.rec('7.1 the referrer''s months recorded applied', 'applied',
  (select public.billing_reward_applied(id, 'sub_bbf1new', now() + interval '3 months') from w1 where role = 'referrer'));
select pg_temp.rec('7.2 recorded once', 'already',
  (select public.billing_reward_applied(id, 'sub_bbf1new', now() + interval '3 months') from w1 where role = 'referrer'));
select public.billing_reward_applied(id, 'sub_bbr1', now() + interval '3 months') from w1 where role = 'referred';
select pg_temp.rec('7.3 one email each', '1:1',
  (select pg_temp.emails(f1, 'referral_reward') || ':' || pg_temp.emails(r1, 'referral_reward') from u));
select pg_temp.rec('7.4 a repeat invoice.paid returns nothing left to apply', '0',
  jsonb_array_length(pg_temp.paid('sub_bbr1', 'in_bbr1c', 6.99) -> 'rewards')::text);
-- R2 cancels before its month is applied.
select pg_temp.sync(r2, 'sub_bbr2', 'canceled', null, now()) from u;
select pg_temp.rec('7.5 a person with no live subscription: their reward dropped', 'referrer',
  (select string_agg(x ->> 'role', ',') from public.referrals r, u,
          jsonb_array_elements(public.billing_pending_rewards(r.id)) x where r.referred_userid = u.r2));
select pg_temp.rec('7.6 with the reason', 'dropped:no live subscription to add the months to',
  (select w.status || ':' || w.reason from public.referral_rewards w join public.referrals r on r.id = w.referral_id, u
    where r.referred_userid = u.r2 and w.role = 'referred'));
select pg_temp.rec('7.7 a qualified referral stays qualified when the friend cancels later', 'qualified:2:1', pg_temp.referral(r2)) from u;


-- 8 --------------------------------------------------------- billing_status
select pg_temp.rec('8.1 the referrer: 2 months applied, 1 on its way', '2:1',
  pg_temp.ask_as(f1, 'select referral_months_earned || '':'' || referral_months_pending from public.billing_status()')) from u;
select pg_temp.rec('8.2 the referrer''s founding was forfeited: not founding now', 'false:claimed',
  pg_temp.ask_as(f1, 'select founding || '':'' || founding_offer from public.billing_status()')) from u;
update public.subscriptions set stripe_schedule_id = 'sub_sched_bbf3' where stripe_subscription_id = 'sub_bbf3';
select pg_temp.rec('8.3 an annual founding member: founding, scheduled, 1 of 1 left', 'true:true:1:1',
  pg_temp.ask_as(f3, 'select founding || '':'' || founding_scheduled || '':'' || discount_payments_total || '':'' || discount_payments_remaining from public.billing_status()')) from u;
select pg_temp.rec('8.4 a member who can still claim sees the offer', 'eligible',
  pg_temp.ask_as(f5, 'select founding_offer from public.billing_status()')) from u;
select pg_temp.rec('8.5 the referred friend: 2 months applied', '2',
  pg_temp.ask_as(r1, 'select referral_months_earned::text from public.billing_status()')) from u;


-- 9 -------------------------------------------------------------------- RLS
select pg_temp.rec('9.1 a person reads their own claim', '1',
  pg_temp.ask_as(f3, 'select count(*)::text from public.founding_claims')) from u;
select pg_temp.rec('9.2 and nobody else''s', '0',
  pg_temp.ask_as(r1, 'select count(*)::text from public.founding_claims')) from u;
select pg_temp.rec('9.3 their own invoices only', '4',
  pg_temp.ask_as(r1, 'select count(*)::text from public.billing_invoices')) from u;
select pg_temp.rec('9.4 the referred friend reads their referral', '1',
  pg_temp.ask_as(r1, 'select count(*)::text from public.referrals')) from u;
select pg_temp.rec('9.5 the referrer doesn''t read who they referred', '0',
  pg_temp.ask_as(f1, 'select count(*)::text from public.referrals')) from u;
select pg_temp.rec('9.6 their own rewards only (2 of the 4 recorded)', '2:4',
  pg_temp.ask_as(f1, 'select count(*)::text from public.referral_rewards') || ':' ||
  (select count(*)::text from public.referral_rewards w join public.referrals r on r.id = w.referral_id, u
    where r.referrer_userid = u.f1)) from u;
select pg_temp.rec('9.7 nobody writes a claim', '42501',
  pg_temp.try_as(f5, format('insert into public.founding_claims (userid, plan, checkout_session_id, discount_payments) values (%L, ''monthly'', ''cs_bbself'', 6)', f5))) from u;
select pg_temp.rec('9.8 nobody writes a referral', '42501',
  pg_temp.try_as(r5, format('insert into public.referrals (referred_userid, referrer_userid, code) values (%L, %L, ''X'')', r5, f1))) from u;
select pg_temp.rec('9.9 nobody gives themselves months', '42501',
  pg_temp.try_as(r1, 'update public.referral_rewards set months = 2')) from u;
select pg_temp.rec('9.10 the webhook''s claim is service_role only', '42501',
  pg_temp.try_as(f5, format('select public.billing_founding_begin(%L, ''cs_bbself'', ''monthly'', now())', f5))) from u;
select pg_temp.rec('9.11 the webhook''s invoice record is service_role only', '42501',
  pg_temp.try_as(r1, 'select public.billing_invoice_paid(''in_bbself'', ''sub_bbr1'', 6.99, false, now())')) from u;
select pg_temp.rec('9.12 billing_live() is public: the signup form reads it', 'true',
  pg_temp.ask_as(n1, 'select public.billing_live()::text')) from u;


-- 10 ---------------------------------------------------------------- emails
select pg_temp.rec('10.1 a founding subscription gets no plain enrollment email from the sync', '0',
  (select pg_temp.emails(f3, 'enrolled') from u));
select public.billing_subscription_details('sub_bbf3', 'sub_sched_bbf3', now() + interval '90 days', 35.00,
                                           now() + interval '10 days', now() + interval '10 days' - interval '1 year');
select public.billing_subscription_details('sub_bbf3', 'sub_sched_bbf3', now() + interval '90 days', 35.00,
                                           now() + interval '10 days', now() + interval '10 days' - interval '1 year');
select pg_temp.rec('10.2 the founding enrollment email, once, with Stripe''s figure', '1:35.00:true',
  (select count(*) || ':' || max(payload ->> 'amount') || ':' || max(payload ->> 'founding')
     from public.billing_emails e, u where e.userid = u.f3 and e.kind = 'enrolled'));
select public.billing_daily_run(now());
select public.billing_daily_run(now());
select pg_temp.rec('10.3 the discount ends in 10 days: one discount_ending email', '1',
  (select pg_temp.emails(f3, 'discount_ending') from u));
select pg_temp.rec('10.4 still true while nothing changed', '<null>',
  (select coalesce(public.billing_email_still_true(e, now()), '<null>') from public.billing_emails e, u
    where e.userid = u.f3 and e.kind = 'discount_ending'));
select public.billing_sync_subscription(f3, 'cus_bbf3', 'sub_bbf3', 'trialing', 'annual', 70, now() + interval '90 days',
  now() + interval '90 days', false, now() + interval '90 days', null, null, clock_timestamp()) from u;
select pg_temp.rec('10.5 cancelled since: not sent', 'cancelling',
  (select public.billing_email_still_true(e, now()) from public.billing_emails e, u
    where e.userid = u.f3 and e.kind = 'discount_ending'));
-- The webhook records Stripe's next payment after applying the months.
select public.billing_subscription_details('sub_bbr1', null, (e.payload ->> 'next_payment_at')::timestamptz, 6.99, null, null)
  from public.billing_emails e, u where e.userid = u.r1 and e.kind = 'referral_reward';
select pg_temp.rec('10.6 the referral email holds while the next payment is that date', '<null>',
  (select coalesce(public.billing_email_still_true(e, now()), '<null>') from public.billing_emails e, u
    where e.userid = u.r1 and e.kind = 'referral_reward'));
select public.billing_subscription_details('sub_bbr1', null, now() + interval '5 months', 6.99, null, null);
select pg_temp.rec('10.7 and not once it has moved', 'the next payment is now on another date',
  (select public.billing_email_still_true(e, now()) from public.billing_emails e, u
    where e.userid = u.r1 and e.kind = 'referral_reward'));


-- The summary is the LAST row.
with tally as (
  select count(*) as total, count(*) filter (where not pass) as failed from bb_results
)
select check_ as check, expected, actual, pass
  from (select seq, check_, expected, actual, pass from bb_results
        union all
        select 2147483647, 'SUMMARY', 'ALL PASS (94 checks, 0 false)',
               t.total || ' rows, ' || t.failed || ' false -- '
                 || case when t.failed = 0 and t.total = 94 then 'ALL PASS' else 'NOT PASSED' end,
               t.failed = 0 and t.total = 94
          from tally t) x
 order by seq;

rollback;
