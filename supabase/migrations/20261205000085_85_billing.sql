-- =====================================================================
-- Sorrel 85: billing, Build A (docs/Payments.md sections 4-8, with the
-- Phase 1 rulings of 2026-12-03 in section 11, which override them)
--
-- Regular subscriptions only: no founding schedule, no referrals (Build B).
-- Stripe is the one source of truth. Sorrel keeps a small copy of each
-- subscription, written ONLY by the webhook (app/api/stripe/webhook),
-- which runs as service_role and can do exactly one thing: execute the
-- SECURITY DEFINER billing_* functions below. service_role gets no
-- privilege on any table here -- not even TRUNCATE (ruling 1).
--
--   billing_launch      one row: live_at. NULL = billing off (beta) --
--                       the state of every project until Matt sets it.
--                       THE gate (BILLING_LIVE_AT); nothing else stores it.
--   billing_customers   user -> Stripe customer
--   subscriptions       DROPPED AND RECREATED (ruling 2; 0 rows on dev
--                       and production, counted read-only 2026-12-05)
--   stripe_events       every webhook event id, so a retry is harmless
--   billing_emails      the email queue and its record, one row per email
--                       ever owed; unique (userid, kind, ref) = once each
--   billing_consents    the consent given on /billing/enroll: when, the
--                       wording and its version, the amounts and dates
--                       shown (ruling 4)
--
-- profiles.subscription_plan and subscription_status are retired.
--
-- Access (section 7, ruling 3). billing_access_state() is THE rule; every
-- reader -- has_access(), billing_status(), the daily job -- calls it.
--   beta           billing not live yet: full access
--   subscribed     trialing, active or past_due: full access (a
--                  cancel-at-period-end subscription stays active until
--                  the period ends, so it's here until then)
--   launch_window  account created before live_at, within 30 days of it,
--                  no live subscription: full access
--   ended          had a subscription, or had the launch window, and
--                  neither is live now: no app access
--   needs_plan     created after launch and never subscribed: no app
--                  access; the app sends them to /billing/enroll
--
-- Ended accounts can't write, at the database (ruling 3):
--   - a RESTRICTIVE policy per write command on every table that has a
--     write policy, AND-ed with the existing ones: has_access();
--   - for the SECURITY DEFINER functions, which bypass RLS: a
--     statement-level trigger on every user-data table that refuses a
--     write by a signed-in user without access. It stands in for "a
--     check in every writing definer RPC": it covers all twelve of
--     today's, and any written later, without restating their bodies.
--   Reads of their own rows stay allowed (the export reads them).
--   Never in apply_user_timezone(): it runs on every request for every
--   role (migration 42).
--   The one way past the trigger is delete_user_data(), which sets
--   sorrel.deleting_account for its own transaction.
--
-- Deletion (section 7, ruling 9): delete_user_data(p_uid) is the body
-- delete_own_account() had; delete_own_account() is now a wrapper, and
-- the 12-month job calls delete_user_data() directly -- the SAME path.
-- Cancelling the Stripe subscription first is the app's job
-- (lib/actions/account.ts): Postgres can't call Stripe synchronously.
--
-- Lapsed data (section 1): a daily pg_cron job emails 30 and 7 days
-- before, and deletes on the day -- 12 months after access ended, in the
-- user's zone -- but only once the 7-day email has been sent at least 7
-- days earlier, so nobody is deleted unwarned. Resubscribing makes the
-- state not-ended, so nothing is deleted.
--
-- Emails: billing_emails_run() sends through Resend with pg_net, as
-- migration 77 does. Vault secrets (Matt, in the dashboard):
--   billing_emails_resend_key   a Resend key, sending access only
--   billing_emails_mode         'log' records the email without sending
--   billing_operator_to         where operator alerts go (disputes)
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. Retire the old billing columns and table
-- ---------------------------------------------------------------------
do $$
begin
  if exists (select 1 from public.subscriptions) then
    raise exception 'migration 85: public.subscriptions has rows; stop (ruling 2)';
  end if;
end
$$;

drop table public.subscriptions;

alter table public.profiles
  drop constraint profiles_subscription_plan_check,
  drop constraint profiles_subscription_status_check,
  drop column subscription_plan,
  drop column subscription_status;


-- ---------------------------------------------------------------------
-- 2. billing_launch: the one gate
-- ---------------------------------------------------------------------
create table public.billing_launch (
  id         boolean primary key default true,
  live_at    timestamptz,
  updated_at timestamptz not null default now(),
  constraint billing_launch_singleton check (id)
);

comment on table public.billing_launch is
  'One row. live_at is when billing goes live on THIS project (BILLING_LIVE_AT); null = billing off, full access for everyone. Set by Matt with SQL, per project. Read only through billing_access_state(); no API role can read it (migration 85).';

insert into public.billing_launch default values;

alter table public.billing_launch enable row level security;
revoke all on table public.billing_launch from public, anon, authenticated, service_role;


-- ---------------------------------------------------------------------
-- 3. The tables
-- ---------------------------------------------------------------------
create table public.billing_customers (
  userid             uuid primary key references public.profiles(id) on delete cascade,
  stripe_customer_id text not null,
  created_at         timestamptz not null default now(),
  constraint billing_customers_stripe_customer_id_key unique (stripe_customer_id),
  constraint billing_customers_stripe_customer_id_shape check (stripe_customer_id ~ '^cus_[A-Za-z0-9]+$')
);

comment on table public.billing_customers is
  'Which Stripe customer is this user. Written only by billing_link_customer() (the webhook). The user reads their own (migration 85).';

create table public.subscriptions (
  stripe_subscription_id      text primary key,
  userid                      uuid not null references public.profiles(id) on delete cascade,
  stripe_customer_id          text not null,
  status                      text not null,
  plan                        text not null,
  -- The price per period, in dollars, as Stripe states it.
  amount                      numeric(12,2) not null,
  trial_end                   timestamptz,
  current_period_end          timestamptz,
  cancel_at_period_end        boolean not null default false,
  cancel_at                   timestamptz,
  canceled_at                 timestamptz,
  ended_at                    timestamptz,
  -- Build B. Kept now so its columns don't need a second recreate.
  founding                    boolean not null default false,
  discount_payments_remaining smallint,
  forfeited_at                timestamptz,
  -- The last failed payment; cleared by the next paid invoice.
  payment_failed_at           timestamptz,
  -- Out-of-order protection: an event older than this is ignored.
  last_event_created          timestamptz not null,
  created_at                  timestamptz not null default now(),
  updated_at                  timestamptz not null default now(),
  constraint subscriptions_id_shape check (stripe_subscription_id ~ '^sub_[A-Za-z0-9]+$'),
  constraint subscriptions_status_check check (status in (
    'trialing', 'active', 'past_due', 'canceled', 'unpaid',
    'incomplete', 'incomplete_expired', 'paused')),
  constraint subscriptions_plan_check check (plan in ('monthly', 'annual')),
  constraint subscriptions_amount_check check (amount >= 0)
);

comment on table public.subscriptions is
  'Sorrel''s copy of each Stripe subscription: status, plan, amount, trial end, period end, cancel-at-period-end, ended. Stripe wins any disagreement. Written only by billing_sync_subscription() and billing_invoice_event() (the webhook). The user reads their own (migration 85).';

-- One live subscription per user (ruling 9).
create unique index subscriptions_one_live_per_user on public.subscriptions (userid)
  where status in ('trialing', 'active', 'past_due', 'unpaid', 'incomplete', 'paused');
create index subscriptions_userid_idx on public.subscriptions (userid);

create table public.stripe_events (
  id           text primary key,
  type         text not null,
  created      timestamptz not null,
  received_at  timestamptz not null default now(),
  processed_at timestamptz,
  outcome      text,
  constraint stripe_events_id_shape check (id ~ '^evt_[A-Za-z0-9]+$')
);

comment on table public.stripe_events is
  'Every Stripe webhook event received: id, type, Stripe''s created time, and when it was processed. An event already processed is acknowledged and skipped. No user data. No API role can read it (migration 85).';

create table public.billing_emails (
  id                 bigint generated always as identity primary key,
  -- null: an operator alert, sent to billing_operator_to.
  userid             uuid references public.profiles(id) on delete cascade,
  kind               text not null,
  -- What makes it "once": a subscription id, a date, a dispute id.
  ref                text not null,
  payload            jsonb not null default '{}'::jsonb,
  subject            text,
  body               text,
  created_at         timestamptz not null default now(),
  sent_at            timestamptz,
  attempts           smallint not null default 0,
  pending_request_id bigint,
  pending_sent_at    timestamptz,
  last_status        text not null default 'queued',
  constraint billing_emails_once unique nulls not distinct (userid, kind, ref),
  constraint billing_emails_kind_check check (kind in (
    'enrolled', 'cancel_scheduled', 'trial_ending',
    'launch_window_14', 'launch_window_3',
    'retention_30', 'retention_7',
    'dispute', 'duplicate_subscription')),
  constraint billing_emails_operator_kinds check (
    (userid is null) = (kind in ('dispute', 'duplicate_subscription')))
);

comment on table public.billing_emails is
  'Every billing email Sorrel owes or has sent, one row each: unique (userid, kind, ref), so none repeats. Queued by the webhook functions and billing_daily_run(); sent by billing_emails_run() (pg_cron, Resend via pg_net). subject and body are what was sent. The user reads their own (migration 85).';

create index billing_emails_unsent_idx on public.billing_emails (id) where sent_at is null;

create table public.billing_consents (
  id                  uuid primary key default gen_random_uuid(),
  userid              uuid not null references public.profiles(id) on delete cascade,
  checkout_session_id text not null,
  plan                text not null,
  wording_version     text not null,
  wording             text not null,
  -- The amounts and dates the screen showed, as shown.
  shown               jsonb not null,
  consented_at        timestamptz not null default now(),
  constraint billing_consents_session_key unique (checkout_session_id),
  constraint billing_consents_session_shape check (checkout_session_id ~ '^cs_[A-Za-z0-9_]+$'),
  constraint billing_consents_plan_check check (plan in ('monthly', 'annual')),
  constraint billing_consents_wording_size check (char_length(wording) between 1 and 2000)
);

comment on table public.billing_consents is
  'The consent given on /billing/enroll (ruling 4): when, the wording and its version, and the amounts and dates shown -- the evidence if a charge is disputed. Written only by record_checkout_consent() as the user, before they go to Stripe. The user reads their own (migration 85).';

-- RLS on everywhere. The user reads their own; nobody writes through the
-- API. service_role gets nothing at all (ruling 1).
alter table public.billing_customers enable row level security;
alter table public.subscriptions     enable row level security;
alter table public.stripe_events     enable row level security;
alter table public.billing_emails    enable row level security;
alter table public.billing_consents  enable row level security;

create policy billing_customers_select_own on public.billing_customers
  for select to authenticated using (userid = (select auth.uid()));
create policy subscriptions_select_own on public.subscriptions
  for select to authenticated using (userid = (select auth.uid()));
create policy billing_emails_select_own on public.billing_emails
  for select to authenticated using (userid = (select auth.uid()));
create policy billing_consents_select_own on public.billing_consents
  for select to authenticated using (userid = (select auth.uid()));

revoke all on table public.billing_customers from public, anon, authenticated, service_role;
revoke all on table public.subscriptions     from public, anon, authenticated, service_role;
revoke all on table public.stripe_events     from public, anon, authenticated, service_role;
revoke all on table public.billing_emails    from public, anon, authenticated, service_role;
revoke all on table public.billing_consents  from public, anon, authenticated, service_role;
revoke all on sequence public.billing_emails_id_seq from public, anon, authenticated, service_role;

grant select on table public.billing_customers to authenticated;
grant select on table public.subscriptions     to authenticated;
grant select on table public.billing_emails    to authenticated;
grant select on table public.billing_consents  to authenticated;


-- ---------------------------------------------------------------------
-- 4. Access: THE rule
-- ---------------------------------------------------------------------

-- Days of full access existing accounts get from live_at (section 1).
-- lib/billing.ts LAUNCH_WINDOW_DAYS is the same number; its test reads it
-- from here.
create function public.billing_launch_window_days()
returns integer
language sql
immutable
set search_path to ''
as $$
  select 30;
$$;

revoke all on function public.billing_launch_window_days() from public, anon, authenticated, service_role;

create function public.billing_access_state(p_userid uuid, p_now timestamptz)
returns text
language plpgsql
stable
security definer
set search_path to ''
as $$
declare
  v_live    timestamptz;
  v_created timestamptz;
begin
  select l.live_at into v_live from public.billing_launch l where l.id;
  if v_live is null or p_now < v_live then
    return 'beta';
  end if;

  if exists (select 1 from public.subscriptions s
              where s.userid = p_userid
                and s.status in ('trialing', 'active', 'past_due')) then
    return 'subscribed';
  end if;

  select u.created_at into v_created from auth.users u where u.id = p_userid;
  if v_created is null then
    return 'none';
  end if;

  if v_created < v_live then
    if p_now < v_live + make_interval(days => public.billing_launch_window_days()) then
      return 'launch_window';
    end if;
    return 'ended';
  end if;

  if exists (select 1 from public.subscriptions s where s.userid = p_userid) then
    return 'ended';
  end if;
  return 'needs_plan';
end
$$;

comment on function public.billing_access_state(uuid, timestamptz) is
  'THE access rule (Payments.md section 7, migration 85): beta (billing not live), subscribed (trialing/active/past_due), launch_window (account older than live_at, within 30 days of it), ended (had a subscription or a launch window, none live now), needs_plan (new since launch, never subscribed), none (no such user). Internal: has_access(), billing_status() and the daily job call it.';

revoke all on function public.billing_access_state(uuid, timestamptz) from public, anon, authenticated, service_role;

-- When an account without access lost it: the latest a subscription
-- ended, the end of its launch window, or (never subscribed since
-- launch) its creation. Null while it has access.
create function public.billing_access_ended_at(p_userid uuid, p_now timestamptz)
returns timestamptz
language sql
stable
security definer
set search_path to ''
as $$
  select case
    when public.billing_access_state(p_userid, p_now) not in ('ended', 'needs_plan') then null
    else greatest(
      (select max(coalesce(s.ended_at, s.canceled_at, s.updated_at))
         from public.subscriptions s where s.userid = p_userid),
      (select case when u.created_at < l.live_at
                   then l.live_at + make_interval(days => public.billing_launch_window_days())
                   else u.created_at end
         from auth.users u cross join public.billing_launch l
        where u.id = p_userid and l.id))
  end;
$$;

revoke all on function public.billing_access_ended_at(uuid, timestamptz) from public, anon, authenticated, service_role;

-- The day an ended account's data is deleted: 12 months after access
-- ended, on the user's calendar.
create function public.billing_deletion_day(p_userid uuid, p_now timestamptz)
returns date
language sql
stable
security definer
set search_path to ''
as $$
  select (public.user_day(p_userid, e.ended) + interval '12 months')::date
    from (select public.billing_access_ended_at(p_userid, p_now) as ended) e
   where e.ended is not null;
$$;

revoke all on function public.billing_deletion_day(uuid, timestamptz) from public, anon, authenticated, service_role;

create function public.has_access()
returns boolean
language sql
stable
security definer
set search_path to ''
as $$
  select auth.uid() is not null
     and public.billing_access_state(auth.uid(), now()) in ('beta', 'subscribed', 'launch_window');
$$;

comment on function public.has_access() is
  'Whether the caller may use the app: billing_access_state() is beta, subscribed or launch_window. In every write policy (restrictive) and the write guard trigger (migration 85).';

revoke all on function public.has_access() from public, anon, authenticated, service_role;
grant execute on function public.has_access() to authenticated;


-- billing_status(): everything the app's billing screens and the proxy
-- read, for the caller only, in one row.
create function public.billing_status()
returns table (
  state                text,
  live_at              timestamptz,
  window_ends_at       timestamptz,
  plan                 text,
  status               text,
  amount               numeric,
  trial_end            timestamptz,
  current_period_end   timestamptz,
  cancel_at_period_end boolean,
  cancel_at            timestamptz,
  payment_failed       boolean,
  stripe_subscription_id text,
  stripe_customer_id   text,
  ended_at             timestamptz,
  deletion_on          date
)
language sql
stable
security definer
set search_path to ''
as $$
  with me as (select auth.uid() as uid),
       st as (select public.billing_access_state(me.uid, now()) as state from me),
       sub as (
         select s.* from public.subscriptions s, me
          where s.userid = me.uid
          order by (s.status in ('trialing', 'active', 'past_due', 'unpaid', 'incomplete', 'paused')) desc,
                   s.created_at desc
          limit 1)
  select st.state,
         l.live_at,
         case when u.created_at < l.live_at
              then l.live_at + make_interval(days => public.billing_launch_window_days()) end,
         sub.plan,
         sub.status,
         sub.amount,
         sub.trial_end,
         sub.current_period_end,
         coalesce(sub.cancel_at_period_end, false) or sub.cancel_at is not null,
         coalesce(sub.cancel_at, case when sub.cancel_at_period_end then sub.current_period_end end),
         sub.payment_failed_at is not null or sub.status = 'past_due',
         sub.stripe_subscription_id,
         c.stripe_customer_id,
         public.billing_access_ended_at(me.uid, now()),
         public.billing_deletion_day(me.uid, now())
    from me
    cross join st
    cross join public.billing_launch l
    join auth.users u on u.id = me.uid
    left join sub on true
    left join public.billing_customers c on c.userid = me.uid
   where l.id;
$$;

comment on function public.billing_status() is
  'The caller''s billing state in one row: the access state (billing_access_state), live_at, the launch window''s end (accounts older than launch), their latest subscription (live first), whether a payment failed, their Stripe customer, when access ended and the day lapsed data is deleted. Read-only; scoped to auth.uid() (migration 85).';

revoke all on function public.billing_status() from public, anon, authenticated, service_role;
grant execute on function public.billing_status() to authenticated;


-- ---------------------------------------------------------------------
-- 5. Ended accounts can't write
-- ---------------------------------------------------------------------

-- (a) Restrictive policies: AND-ed with each table's own.
do $$
declare
  t text;
begin
  foreach t in array array[
    'accounts', 'budgets', 'categories', 'category_groups', 'goal_contributions',
    'goals', 'investments', 'notifications', 'profiles', 'recurring_transactions',
    'settings', 'transactions'] loop
    execute format(
      'create policy %I on public.%I as restrictive for insert to authenticated with check ((select public.has_access()))',
      t || '_insert_requires_access', t);
    execute format(
      'create policy %I on public.%I as restrictive for update to authenticated using ((select public.has_access())) with check ((select public.has_access()))',
      t || '_update_requires_access', t);
    execute format(
      'create policy %I on public.%I as restrictive for delete to authenticated using ((select public.has_access()))',
      t || '_delete_requires_access', t);
  end loop;
end
$$;

-- (b) The guard trigger: every write to user data, through any path.
create function public.refuse_write_without_access()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
begin
  -- No signed-in user (the auth signup trigger, cron, the webhook): not
  -- a person acting, nothing to check. delete_user_data(): the one way
  -- past, for deletion only.
  if auth.uid() is null
     or coalesce(current_setting('sorrel.deleting_account', true), '') = 'on' then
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
  'Statement-level BEFORE trigger on every user-data table: refuses any write by a signed-in user whose billing_access_state() is not beta, subscribed or launch_window (42501 no_access), through PostgREST or any SECURITY DEFINER function. Skipped with no user (signup trigger, cron, webhook) and inside delete_user_data() (migration 85).';

revoke all on function public.refuse_write_without_access() from public, anon, authenticated, service_role;

do $$
declare
  t text;
begin
  foreach t in array array[
    'accounts', 'budgets', 'categories', 'category_groups', 'goal_contributions',
    'goals', 'investments', 'notifications', 'profiles', 'recurring_transactions',
    'settings', 'transactions', 'same_bill_answers', 'imports', 'import_pairings',
    'transfer_conversions', 'user_activity_days', 'beta_survey_responses',
    'founding_members'] loop
    execute format(
      'create trigger %I before insert or update or delete on public.%I for each statement execute function public.refuse_write_without_access()',
      'trg_' || t || '_requires_access', t);
  end loop;
end
$$;


-- ---------------------------------------------------------------------
-- 6. Deletion: one path
-- ---------------------------------------------------------------------
create function public.delete_user_data(p_userid uuid)
returns void
language plpgsql
security definer
set search_path to ''
as $$
begin
  if p_userid is null then
    raise exception 'delete_user_data: no user' using errcode = '22023';
  end if;

  -- Past the access guard, for this transaction only: an ended account
  -- can always delete itself.
  perform set_config('sorrel.deleting_account', 'on', true);

  -- children -> parents, so no ON DELETE RESTRICT FK is ever checked with
  -- its referencing rows still present (see 14 for the full reasoning).
  delete from public.goal_contributions
   where goalid in (select id from public.goals where userid = p_userid);

  delete from public.transfer_conversions    where userid = p_userid;
  delete from public.import_pairings         where userid = p_userid;
  delete from public.transactions            where userid = p_userid;
  delete from public.imports                 where userid = p_userid;
  delete from public.recurring_transactions  where userid = p_userid;
  delete from public.investments             where userid = p_userid;
  delete from public.budgets                 where userid = p_userid;
  delete from public.goals                   where userid = p_userid;
  delete from public.accounts                where userid = p_userid;
  delete from public.categories              where userid = p_userid;
  delete from public.category_groups         where userid = p_userid;
  delete from public.notifications           where userid = p_userid;
  delete from public.settings                where userid = p_userid;
  -- subscriptions, billing_customers, billing_emails, billing_consents,
  -- founding_members and the other profile children go with the profile
  -- (ON DELETE CASCADE). founding_places never goes down: a place is
  -- never reissued. Stripe keeps its own payment records.

  -- PKCE flow scratch rows -- no FK to auth.users, so not covered by the
  -- cascade below.
  delete from auth.flow_state where user_id = p_userid;

  -- The account itself. Cascades to public.profiles and the rest of auth.*.
  delete from auth.users where id = p_userid;

  perform set_config('sorrel.deleting_account', '', true);
end;
$$;

comment on function public.delete_user_data(uuid) is
  $$Permanently deletes one user: every owned row in public.*, their auth.flow_state rows, then their auth.users row, which cascades to profiles (and the billing tables) and the rest of auth.*. THE deletion path: delete_own_account() and the 12-month lapsed-data job both call it (migration 85; body from 80). Internal: no API role may run it.$$;

revoke all on function public.delete_user_data(uuid) from public, anon, authenticated, service_role;

create or replace function public.delete_own_account()
returns void
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'delete_own_account: no authenticated user';
  end if;
  perform public.delete_user_data(v_uid);
end;
$$;

comment on function public.delete_own_account() is
  $$Permanently deletes the calling user (auth.uid()) through delete_user_data(). Irreversible, no backup. Takes no argument by design -- a caller can only delete themselves. Allowed with or without access. The app cancels any live Stripe subscription first, and stops if that fails (migration 85).$$;


-- ---------------------------------------------------------------------
-- 7. The webhook's functions (service_role only)
-- ---------------------------------------------------------------------

-- Claim an event: 'new' the first time, 'retry' if seen but never
-- finished (a crash part-way: do it again -- every write below is
-- idempotent), 'done' if already processed (acknowledge and skip).
create function public.billing_begin_event(p_id text, p_type text, p_created timestamptz)
returns text
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_processed timestamptz;
begin
  insert into public.stripe_events (id, type, created)
  values (p_id, p_type, p_created)
  on conflict (id) do nothing;
  if found then
    return 'new';
  end if;
  select e.processed_at into v_processed from public.stripe_events e where e.id = p_id;
  return case when v_processed is null then 'retry' else 'done' end;
end
$$;

create function public.billing_finish_event(p_id text, p_outcome text)
returns void
language sql
security definer
set search_path to ''
as $$
  update public.stripe_events
     set processed_at = now(), outcome = left(p_outcome, 200)
   where id = p_id;
$$;

-- checkout.session.completed: the user (client_reference_id, set on the
-- server) and their Stripe customer. 'no_user' when the account is gone.
create function public.billing_link_customer(p_userid uuid, p_customer_id text)
returns text
language plpgsql
security definer
set search_path to ''
as $$
begin
  if not exists (select 1 from public.profiles p where p.id = p_userid) then
    return 'no_user';
  end if;
  insert into public.billing_customers (userid, stripe_customer_id)
  values (p_userid, p_customer_id)
  on conflict (userid) do update set stripe_customer_id = excluded.stripe_customer_id;
  return 'linked';
end
$$;

-- customer.subscription.created / .updated / .deleted, and
-- trial_will_end: copy the subscription. The user is the subscription's
-- metadata userid (set on the server at checkout), else whoever owns the
-- customer. Events older than the last applied are ignored.
create function public.billing_sync_subscription(
  p_userid               uuid,
  p_customer_id          text,
  p_subscription_id      text,
  p_status               text,
  p_plan                 text,
  p_amount               numeric,
  p_trial_end            timestamptz,
  p_current_period_end   timestamptz,
  p_cancel_at_period_end boolean,
  p_cancel_at            timestamptz,
  p_canceled_at          timestamptz,
  p_ended_at             timestamptz,
  p_event_created        timestamptz
)
returns text
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_uid    uuid;
  v_prev   public.subscriptions%rowtype;
  v_ends   timestamptz;
begin
  select p.id into v_uid from public.profiles p where p.id = p_userid;
  if v_uid is null then
    select c.userid into v_uid from public.billing_customers c where c.stripe_customer_id = p_customer_id;
  end if;
  if v_uid is null then
    return 'no_user';
  end if;

  select * into v_prev from public.subscriptions s where s.stripe_subscription_id = p_subscription_id for update;
  if found and v_prev.last_event_created > p_event_created then
    return 'stale';
  end if;

  begin
    insert into public.subscriptions as s (
      stripe_subscription_id, userid, stripe_customer_id, status, plan, amount,
      trial_end, current_period_end, cancel_at_period_end, cancel_at, canceled_at,
      ended_at, last_event_created)
    values (
      p_subscription_id, v_uid, p_customer_id, p_status, p_plan, p_amount,
      p_trial_end, p_current_period_end, coalesce(p_cancel_at_period_end, false), p_cancel_at, p_canceled_at,
      p_ended_at, p_event_created)
    on conflict (stripe_subscription_id) do update set
      status               = excluded.status,
      plan                 = excluded.plan,
      amount               = excluded.amount,
      trial_end            = excluded.trial_end,
      current_period_end   = excluded.current_period_end,
      cancel_at_period_end = excluded.cancel_at_period_end,
      cancel_at            = excluded.cancel_at,
      canceled_at          = excluded.canceled_at,
      ended_at             = excluded.ended_at,
      last_event_created   = excluded.last_event_created,
      updated_at           = now();
  exception when unique_violation then
    -- A second live subscription for one user (two checkouts at once).
    -- Not stored; Matt is told, once per subscription, to sort it out in
    -- Stripe. Ids only.
    insert into public.billing_emails (userid, kind, ref, payload)
    values (null, 'duplicate_subscription', p_subscription_id,
            jsonb_build_object('subscription', p_subscription_id))
    on conflict on constraint billing_emails_once do nothing;
    return 'duplicate_live';
  end;

  -- Enrollment complete: the first time this subscription is seen live.
  if p_status in ('trialing', 'active') then
    insert into public.billing_emails (userid, kind, ref, payload)
    values (v_uid, 'enrolled', p_subscription_id,
            jsonb_build_object('plan', p_plan, 'amount', p_amount,
                               'trial_end', p_trial_end, 'period_end', p_current_period_end))
    on conflict on constraint billing_emails_once do nothing;
  end if;

  -- Cancellation confirmed: once per subscription and end date, while it
  -- is still running.
  v_ends := coalesce(p_cancel_at, case when p_cancel_at_period_end then p_current_period_end end);
  if v_ends is not null and p_status in ('trialing', 'active', 'past_due') then
    insert into public.billing_emails (userid, kind, ref, payload)
    values (v_uid, 'cancel_scheduled', p_subscription_id || ':' || extract(epoch from v_ends)::bigint,
            jsonb_build_object('ends_at', v_ends, 'trialing', p_status = 'trialing'))
    on conflict on constraint billing_emails_once do nothing;
  end if;

  return 'synced';
end
$$;

-- invoice.paid / invoice.payment_failed: the in-app "card didn't go
-- through" line. Unknown subscriptions are ignored.
create function public.billing_invoice_event(p_subscription_id text, p_paid boolean, p_event_created timestamptz)
returns text
language plpgsql
security definer
set search_path to ''
as $$
begin
  update public.subscriptions s
     set payment_failed_at = case when p_paid then null else p_event_created end,
         updated_at = now()
   where s.stripe_subscription_id = p_subscription_id
     and (s.payment_failed_at is null or s.payment_failed_at <= p_event_created);
  return case when found then 'recorded' else 'unknown' end;
end
$$;

-- charge.dispute.created: tell Matt -- counts and amounts only.
create function public.billing_dispute_alert(p_dispute_id text, p_amount numeric)
returns text
language plpgsql
security definer
set search_path to ''
as $$
begin
  insert into public.billing_emails (userid, kind, ref, payload)
  values (null, 'dispute', p_dispute_id,
          jsonb_build_object('amount', p_amount,
            'total', (select count(*) + 1 from public.billing_emails e where e.kind = 'dispute')))
  on conflict on constraint billing_emails_once do nothing;
  return 'queued';
end
$$;

do $$
declare
  f text;
begin
  foreach f in array array[
    'public.billing_begin_event(text, text, timestamptz)',
    'public.billing_finish_event(text, text)',
    'public.billing_link_customer(uuid, text)',
    'public.billing_sync_subscription(uuid, text, text, text, text, numeric, timestamptz, timestamptz, boolean, timestamptz, timestamptz, timestamptz, timestamptz)',
    'public.billing_invoice_event(text, boolean, timestamptz)',
    'public.billing_dispute_alert(text, numeric)'] loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end
$$;


-- ---------------------------------------------------------------------
-- 8. Consent, written by the user before they go to Stripe
-- ---------------------------------------------------------------------
create function public.record_checkout_consent(
  p_checkout_session_id text,
  p_plan                text,
  p_wording_version     text,
  p_wording             text,
  p_shown               jsonb
)
returns void
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'record_checkout_consent: no authenticated user' using errcode = '42501';
  end if;
  insert into public.billing_consents (userid, checkout_session_id, plan, wording_version, wording, shown)
  values (v_uid, p_checkout_session_id, p_plan, p_wording_version, p_wording, coalesce(p_shown, '{}'::jsonb));
end
$$;

comment on function public.record_checkout_consent(text, text, text, text, jsonb) is
  'Records the caller''s consent from /billing/enroll against the Checkout Session it opens: wording, its version, the amounts and dates shown (ruling 4). Allowed without access: an ended account resubscribes through it (migration 85).';

revoke all on function public.record_checkout_consent(text, text, text, text, jsonb) from public, anon, authenticated, service_role;
grant execute on function public.record_checkout_consent(text, text, text, text, jsonb) to authenticated;


-- ---------------------------------------------------------------------
-- 9. The emails' words
-- ---------------------------------------------------------------------
create function public.billing_email_text(
  p_kind    text,
  p_payload jsonb,
  p_tz      text,
  out subject text,
  out body    text
)
language plpgsql
stable
set search_path to ''
as $$
declare
  v_site  constant text := 'https://mysorrel.com';
  v_tz    text := coalesce(nullif(p_tz, ''), 'UTC');
  v_amt   text;
  v_per   text;
  v_d1    text;
  v_d2    text;
begin
  -- A name Postgres doesn't know means UTC (CLAUDE.md "Timezone").
  if not exists (select 1 from pg_catalog.pg_timezone_names where name = v_tz) then
    v_tz := 'UTC';
  end if;

  v_amt := '$' || to_char((p_payload ->> 'amount')::numeric, 'FM999,990.00');
  v_per := case p_payload ->> 'plan' when 'annual' then 'year' else 'month' end;

  if p_kind = 'enrolled' then
    if p_payload ->> 'trial_end' is not null then
      v_d1 := to_char((p_payload ->> 'trial_end')::timestamptz at time zone v_tz, 'FMMonth FMDD, YYYY');
      subject := 'You''re all set with Sorrel';
      body := 'Your Sorrel subscription is set up.' || E'\n\n'
        || 'What you''ll pay' || E'\n'
        || '- Today: $0' || E'\n'
        || '- Free until ' || v_d1 || E'\n'
        || '- Then ' || v_amt || ' / ' || v_per || ', starting ' || v_d1 || E'\n\n'
        || 'Cancel any time before ' || v_d1 || ' in Settings > Billing and you won''t be charged.' || E'\n\n'
        || 'Manage or cancel: ' || v_site || '/settings#billing' || E'\n'
        || 'Terms of Service: ' || v_site || '/terms';
    else
      v_d1 := to_char((p_payload ->> 'period_end')::timestamptz at time zone v_tz, 'FMMonth FMDD, YYYY');
      subject := 'You''re all set with Sorrel';
      body := 'Your Sorrel subscription is set up.' || E'\n\n'
        || 'What you''ll pay' || E'\n'
        || '- Today: ' || v_amt || E'\n'
        || '- Then ' || v_amt || ' / ' || v_per || ', next on ' || v_d1 || E'\n\n'
        || 'Cancel any time in Settings > Billing. You keep full access until the end of what you''ve paid for.' || E'\n\n'
        || 'Manage or cancel: ' || v_site || '/settings#billing' || E'\n'
        || 'Terms of Service: ' || v_site || '/terms';
    end if;

  elsif p_kind = 'cancel_scheduled' then
    v_d1 := to_char((p_payload ->> 'ends_at')::timestamptz at time zone v_tz, 'FMMonth FMDD, YYYY');
    subject := 'Your Sorrel subscription ends on ' || v_d1;
    body := 'Your Sorrel subscription ends on ' || v_d1 || '. '
      || case when (p_payload ->> 'trialing')::boolean
              then 'You won''t be charged.'
              else 'You won''t be charged again.' end || E'\n\n'
      || 'You keep full access until then, and you can undo this in Settings > Billing any time before that date: '
      || v_site || '/settings#billing' || E'\n\n'
      || 'After it ends, you can still download or delete your data. We keep it for 12 months after your subscription ends, and we''ll email you before we delete it.';

  elsif p_kind = 'trial_ending' then
    v_d1 := to_char((p_payload ->> 'trial_end')::timestamptz at time zone v_tz, 'FMMonth FMDD, YYYY');
    subject := 'Your first Sorrel payment is on ' || v_d1;
    body := 'Your free time with Sorrel ends on ' || v_d1 || '. Your first payment, ' || v_amt
      || ', is on that day, then ' || v_amt || ' / ' || v_per || '.' || E'\n\n'
      || 'To cancel before then, go to Settings > Billing: ' || v_site || '/settings#billing';

  elsif p_kind in ('launch_window_14', 'launch_window_3') then
    v_d1 := to_char((p_payload ->> 'window_ends_at')::timestamptz at time zone v_tz, 'FMMonth FMDD, YYYY');
    subject := 'Choose a plan by ' || v_d1 || ' to keep using Sorrel';
    body := 'Sorrel is now a subscription. Choose a plan by ' || v_d1 || ' to keep using it.' || E'\n\n'
      || 'Choose a plan: ' || v_site || '/billing/enroll' || E'\n\n'
      || 'If you don''t, your data stays yours: you can still download or delete it, and we keep it for 12 months.';

  elsif p_kind in ('retention_30', 'retention_7') then
    v_d1 := to_char((p_payload ->> 'deletion_on')::date, 'FMMonth FMDD, YYYY');
    v_d2 := to_char((p_payload ->> 'ended_at')::timestamptz at time zone v_tz, 'FMMonth FMDD, YYYY');
    subject := 'Your Sorrel data will be deleted on ' || v_d1;
    body := 'Your Sorrel access ended on ' || v_d2 || '. We''ve kept everything you added, and we''ll delete it on '
      || v_d1 || '.' || E'\n\n'
      || 'To keep it, choose a plan before then: ' || v_site || '/billing/enroll' || E'\n'
      || 'To take a copy, download your data: ' || v_site || '/billing/ended';

  elsif p_kind = 'dispute' then
    subject := 'Sorrel: a payment was disputed';
    body := 'A payment of ' || v_amt || ' was disputed. Disputes so far: ' || (p_payload ->> 'total') || '.' || E'\n\n'
      || 'Details are in the Stripe dashboard.';

  elsif p_kind = 'duplicate_subscription' then
    subject := 'Sorrel: a second live subscription for one account';
    body := 'Stripe sent a live subscription for an account that already has one: ' || (p_payload ->> 'subscription')
      || '. Sorrel didn''t record it. Cancel or refund it in the Stripe dashboard.';

  else
    raise exception 'billing_email_text: unknown kind %', p_kind using errcode = '22023';
  end if;
end;
$$;

comment on function public.billing_email_text(text, jsonb, text) is
  'Subject and body of a billing email from its kind and payload, dates in the user''s zone (an unknown zone is UTC). Operator alerts carry ids, counts and amounts only (migration 85).';

revoke all on function public.billing_email_text(text, jsonb, text) from public, anon, authenticated, service_role;


-- ---------------------------------------------------------------------
-- 10. The daily job: reminders and lapsed-data deletion
-- ---------------------------------------------------------------------
create function public.billing_daily_run(p_now timestamptz)
returns table (enqueued integer, deleted integer)
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_live    timestamptz;
  v_uid     uuid;
  v_state   text;
  v_today   date;
  v_window  timestamptz;
  v_left    integer;
  v_ended   timestamptz;
  v_delete  date;
  v_sent7   timestamptz;
  v_sub     record;
  v_n       integer;
begin
  enqueued := 0;
  deleted := 0;

  select l.live_at into v_live from public.billing_launch l where l.id;
  if v_live is null or p_now < v_live then
    return next;
    return;
  end if;

  for v_uid in select p.id from public.profiles p order by p.id loop
    v_state := public.billing_access_state(v_uid, p_now);
    v_today := public.user_day(v_uid, p_now);

    -- Launch window: 14 and 3 days before it ends, the nearer one only.
    if v_state = 'launch_window' then
      v_window := v_live + make_interval(days => public.billing_launch_window_days());
      v_left := public.user_day(v_uid, v_window) - v_today;
      if v_left <= 14 then
        insert into public.billing_emails (userid, kind, ref, payload)
        values (v_uid, case when v_left <= 3 then 'launch_window_3' else 'launch_window_14' end,
                public.user_day(v_uid, v_window)::text,
                jsonb_build_object('window_ends_at', v_window))
        on conflict on constraint billing_emails_once do nothing;
        get diagnostics v_n = row_count;
        enqueued := enqueued + v_n;
      end if;
    end if;

    -- A long free period (Build B's 3 free months): Sorrel's own reminder
    -- 14 days before the first charge. A regular 14-day trial is covered
    -- by the enrollment email and Stripe's 7-day reminder.
    if v_state = 'subscribed' then
      for v_sub in
        select s.stripe_subscription_id, s.trial_end, s.amount, s.plan
          from public.subscriptions s
         where s.userid = v_uid and s.status = 'trialing' and s.trial_end > p_now
           and not s.cancel_at_period_end and s.cancel_at is null
           and s.trial_end - s.created_at > interval '15 days'
      loop
        if public.user_day(v_uid, v_sub.trial_end) - v_today <= 14 then
          insert into public.billing_emails (userid, kind, ref, payload)
          values (v_uid, 'trial_ending', v_sub.stripe_subscription_id || ':' || extract(epoch from v_sub.trial_end)::bigint,
                  jsonb_build_object('trial_end', v_sub.trial_end, 'amount', v_sub.amount, 'plan', v_sub.plan))
          on conflict on constraint billing_emails_once do nothing;
          get diagnostics v_n = row_count;
          enqueued := enqueued + v_n;
        end if;
      end loop;
    end if;

    -- Lapsed data: 30 and 7 days before, then the day itself.
    if v_state in ('ended', 'needs_plan') then
      v_ended := public.billing_access_ended_at(v_uid, p_now);
      v_delete := (public.user_day(v_uid, v_ended) + interval '12 months')::date;

      if v_today >= v_delete - 7 then
        insert into public.billing_emails (userid, kind, ref, payload)
        values (v_uid, 'retention_7', v_delete::text,
                jsonb_build_object('deletion_on', v_delete, 'ended_at', v_ended))
        on conflict on constraint billing_emails_once do nothing;
        get diagnostics v_n = row_count;
        enqueued := enqueued + v_n;
      elsif v_today >= v_delete - 30 then
        insert into public.billing_emails (userid, kind, ref, payload)
        values (v_uid, 'retention_30', v_delete::text,
                jsonb_build_object('deletion_on', v_delete, 'ended_at', v_ended))
        on conflict on constraint billing_emails_once do nothing;
        get diagnostics v_n = row_count;
        enqueued := enqueued + v_n;
      end if;

      -- Never unwarned: the 7-day email must have gone out at least 7
      -- days before. If it couldn't be sent, the deletion waits for it.
      -- Delivered means Resend accepted it: a 'logged' row (mode 'log')
      -- reached nobody, so it never lets a deletion through.
      if v_today >= v_delete then
        select e.sent_at into v_sent7 from public.billing_emails e
         where e.userid = v_uid and e.kind = 'retention_7' and e.ref = v_delete::text
           and e.last_status like 'sent (HTTP %';
        if v_sent7 is not null and public.user_day(v_uid, v_sent7) + 7 <= v_today then
          perform public.delete_user_data(v_uid);
          deleted := deleted + 1;
        end if;
      end if;
    end if;
  end loop;

  return next;
end
$$;

comment on function public.billing_daily_run(timestamptz) is
  'The daily billing job''s work, given the clock (migration 85): queues the launch-window reminders (14 and 3 days before), the long-trial reminder (Build B), and the lapsed-data emails (30 and 7 days before the deletion day, 12 months after access ended in the user''s zone); deletes an ended account''s data on the day through delete_user_data(), only once its 7-day email was sent 7+ days earlier. Does nothing before live_at. Returns how many emails it queued and accounts it deleted.';

revoke all on function public.billing_daily_run(timestamptz) from public, anon, authenticated, service_role;


-- ---------------------------------------------------------------------
-- 11. Sending: one sender, each email once
-- ---------------------------------------------------------------------
create function public.billing_emails_settle(
  p_id          bigint,
  p_status_code integer,
  p_timed_out   boolean,
  p_error       text,
  p_now         timestamptz
)
returns void
language plpgsql
security definer
set search_path to ''
as $$
begin
  if p_status_code between 200 and 299 then
    update public.billing_emails
       set sent_at = pending_sent_at, last_status = 'sent (HTTP ' || p_status_code || ')'
     where id = p_id and pending_request_id is not null;
  else
    update public.billing_emails
       set last_status = 'failed: ' || case
             when p_timed_out then 'timed out'
             when p_status_code is not null then 'HTTP ' || p_status_code
             else coalesce(left(p_error, 80), 'no status') end
     where id = p_id and pending_request_id is not null;
  end if;
  update public.billing_emails
     set pending_request_id = null, pending_sent_at = null
   where id = p_id;
end;
$$;

revoke all on function public.billing_emails_settle(bigint, integer, boolean, text, timestamptz) from public, anon, authenticated, service_role;

create function public.billing_emails_run(
  p_now         timestamptz,
  p_mode        text,
  p_key         text,
  p_operator_to text
)
returns void
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_e    record;
  v_resp record;
  v_to   text;
  v_tz   text;
  v_text record;
  v_req  bigint;
begin
  -- Settle the sends in flight.
  for v_e in select e.id, e.pending_request_id, e.pending_sent_at from public.billing_emails e
              where e.pending_request_id is not null for update loop
    select r.status_code, r.timed_out, r.error_msg into v_resp
      from net._http_response r where r.id = v_e.pending_request_id;
    if found then
      perform public.billing_emails_settle(v_e.id, v_resp.status_code, coalesce(v_resp.timed_out, false), v_resp.error_msg, p_now);
    elsif v_e.pending_sent_at < p_now - interval '1 hour' then
      perform public.billing_emails_settle(v_e.id, null, false, 'no response', p_now);
    end if;
  end loop;

  -- Then everything unsent, up to 5 tries each, oldest first.
  for v_e in select e.* from public.billing_emails e
              where e.sent_at is null and e.pending_request_id is null and e.attempts < 5
              order by e.id limit 50 for update skip locked loop
    if v_e.userid is null then
      v_to := nullif(btrim(coalesce(p_operator_to, '')), '');
      v_tz := 'America/New_York';
    else
      select u.email, s.timezone into v_to, v_tz
        from auth.users u left join public.settings s on s.userid = u.id
       where u.id = v_e.userid;
    end if;

    select * into v_text from public.billing_email_text(v_e.kind, v_e.payload, v_tz);

    if p_mode = 'log' then
      update public.billing_emails
         set subject = v_text.subject, body = v_text.body, sent_at = p_now,
             attempts = attempts + 1, last_status = 'logged'
       where id = v_e.id;
      continue;
    end if;

    if coalesce(btrim(p_key), '') = '' then
      update public.billing_emails set last_status = 'skipped: no billing_emails_resend_key' where id = v_e.id;
      continue;
    end if;
    if v_to is null then
      update public.billing_emails set last_status = 'skipped: no recipient' where id = v_e.id;
      continue;
    end if;

    v_req := net.http_post(
      url := 'https://api.resend.com/emails',
      body := jsonb_build_object(
        'from', 'Sorrel <hello@mysorrel.com>',
        'to', jsonb_build_array(v_to),
        'subject', v_text.subject,
        'text', v_text.body),
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer ' || btrim(p_key),
        -- Resend drops a repeat with the same key: once, even across a
        -- retry whose first try actually landed.
        'Idempotency-Key', 'sorrel-billing-' || v_e.id),
      timeout_milliseconds := 5000);

    update public.billing_emails
       set subject = v_text.subject, body = v_text.body,
           pending_request_id = v_req, pending_sent_at = p_now,
           attempts = attempts + 1, last_status = 'sending'
     where id = v_e.id;
  end loop;
end;
$$;

comment on function public.billing_emails_run(timestamptz, text, text, text) is
  'Sends the billing emails (migration 85): settles pg_net sends in flight (2xx sets sent_at), then sends each unsent row -- to the user''s address, or to the operator for an alert -- through Resend with an idempotency key, up to 5 tries. Mode ''log'' records subject and body as sent without sending. No API role may run it.';

revoke all on function public.billing_emails_run(timestamptz, text, text, text) from public, anon, authenticated, service_role;

create function public.send_billing_emails(p_now timestamptz default now())
returns void
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_mode text;
  v_key  text;
  v_to   text;
begin
  select decrypted_secret into v_mode from vault.decrypted_secrets where name = 'billing_emails_mode';
  select decrypted_secret into v_key  from vault.decrypted_secrets where name = 'billing_emails_resend_key';
  select decrypted_secret into v_to   from vault.decrypted_secrets where name = 'billing_operator_to';
  perform public.billing_emails_run(p_now, btrim(coalesce(v_mode, '')), v_key, v_to);
end;
$$;

create function public.billing_daily(p_now timestamptz default now())
returns void
language sql
security definer
set search_path to ''
as $$
  select null from public.billing_daily_run(p_now);
$$;

revoke all on function public.send_billing_emails(timestamptz) from public, anon, authenticated, service_role;
revoke all on function public.billing_daily(timestamptz) from public, anon, authenticated, service_role;


-- ---------------------------------------------------------------------
-- 12. The schedules
-- ---------------------------------------------------------------------
do $$
begin
  if exists (select 1 from cron.job where jobname = 'billing-daily') then
    perform cron.unschedule('billing-daily');
  end if;
  if exists (select 1 from cron.job where jobname = 'billing-emails') then
    perform cron.unschedule('billing-emails');
  end if;
end
$$;

-- 09:15 UTC: early morning across the US, so a reminder's "today" is
-- the same day for nearly everyone.
select cron.schedule('billing-daily', '15 9 * * *', $job$select public.billing_daily()$job$);
select cron.schedule('billing-emails', '*/5 * * * *', $job$select public.send_billing_emails()$job$);
