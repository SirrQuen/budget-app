-- =====================================================================
-- Sorrel 90: billing, Build B -- the Founding 50 schedule and referral
-- months (docs/Payments.md section 3; rulings in section 11, and section
-- 13 for what Build B found and Matt ruled 2026-12-07)
--
-- Stripe is still the one source of truth; these tables are Sorrel's copy
-- and its bookkeeping, written ONLY by billing_* functions (the webhook,
-- service_role) and, for one column at signup, handle_new_user().
--
--   founding_claims   one per user, ever: the founding schedule they
--                     claimed, and when it was forfeited. A claim never
--                     goes away (except with the account), so a founding
--                     price is never applied twice -- "never re-apply".
--   billing_invoices  every PAID invoice, once (its Stripe id is the key):
--                     what counts founding payments and a referred
--                     friend's paid months, so a repeated invoice.paid
--                     can't count twice
--   referrals         one per referred user: who referred them (a Founding
--                     50 member, ruling 6), and how it was decided
--   referral_rewards  one per (referral, person): the months, and whether
--                     they were applied in Stripe -- recorded once
--
-- The founding offer (section 3.1): verified Founding 50 members, within
-- 30 days of live_at (decision 2: the same 30 days as the launch window,
-- billing_launch_window_days()), with no claim before. The webhook checks
-- it again before it creates the schedule; the browser never chooses a
-- coupon. billing_founding_offer() is THE rule.
--
-- Forfeit (section 3.3): when a founding subscription actually ends
-- (customer.subscription.deleted), the claim and the subscription record
-- it. The claim stays, so no later subscription is founding.
--
-- Referrals (section 3.2):
--   - recorded at signup by handle_new_user(), only once billing is live,
--     only for a code belonging to a Founding 50 member; any other code
--     is ignored without comment (ruling 6);
--   - decided on the referred subscription's THIRD paid invoice (amount
--     paid > 0; trial and $0 invoices never count): qualified if both
--     people have an active subscription then -- trialing or active, no
--     payment failing, not cancelling -- else not qualified;
--   - a failed payment, or the subscription ending, before the third
--     paid invoice disqualifies it for good;
--   - the referrer's first qualified referral is worth 2 months each, the
--     second 1, any later one 0 (recorded, rewarding nothing). Ranked
--     under an advisory lock per referrer, so two at once can't both be
--     "first";
--   - applying the months is the webhook's Stripe call (lib/stripe.ts
--     applyFreeMonths); billing_reward_applied() records it once, and
--     queues the email.
--
-- Emails: two new kinds with their still-true checks (migration 88's
-- rule): discount_ending (the founding discount still active, ending on
-- that date) and referral_reward (the reward still applied, the next
-- payment still on that date). The enrollment and first-payment emails
-- gain their founding wording.
--
-- New user-data tables get the write guard trigger (migration 85). They
-- have no write policies and no write grants, so there is nothing for a
-- restrictive policy to narrow.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. Tables
-- ---------------------------------------------------------------------
create table public.founding_claims (
  userid                 uuid primary key references public.profiles(id) on delete cascade,
  plan                   text not null,
  checkout_session_id    text not null,
  stripe_subscription_id text,
  stripe_schedule_id     text,
  -- How many payments carry founding_half: 6 monthly, 1 annual.
  discount_payments      smallint not null,
  claimed_at             timestamptz not null default now(),
  forfeited_at           timestamptz,
  constraint founding_claims_plan_check check (plan in ('monthly', 'annual')),
  constraint founding_claims_payments_check check (discount_payments = case plan when 'monthly' then 6 else 1 end),
  constraint founding_claims_session_key unique (checkout_session_id),
  constraint founding_claims_subscription_key unique (stripe_subscription_id),
  constraint founding_claims_session_shape check (checkout_session_id ~ '^cs_[A-Za-z0-9_]+$'),
  constraint founding_claims_subscription_shape check (stripe_subscription_id ~ '^sub_[A-Za-z0-9]+$'),
  constraint founding_claims_schedule_shape check (stripe_schedule_id ~ '^sub_sched_[A-Za-z0-9]+$')
);

comment on table public.founding_claims is
  'A Founding 50 member''s claim of the founding schedule (Payments.md 3.1): one per user, ever, so the founding price is never applied twice. forfeited_at is set when the founding subscription ends (3.3). Written only by billing_* functions (the webhook). The user reads their own (migration 90).';

create table public.billing_invoices (
  stripe_invoice_id      text primary key,
  stripe_subscription_id text not null,
  userid                 uuid not null references public.profiles(id) on delete cascade,
  amount_paid            numeric(12,2) not null,
  -- The invoice carried a discount: on a founding subscription, a
  -- founding_half payment (the only coupon Sorrel applies).
  discounted             boolean not null,
  paid_at                timestamptz not null,
  created_at             timestamptz not null default now(),
  constraint billing_invoices_id_shape check (stripe_invoice_id ~ '^in_[A-Za-z0-9]+$'),
  constraint billing_invoices_amount_check check (amount_paid >= 0)
);

comment on table public.billing_invoices is
  'Every paid subscription invoice, once (keyed by Stripe''s id): counts founding payments and a referred friend''s paid months. Written only by billing_invoice_paid() (the webhook). The user reads their own (migration 90).';

create index billing_invoices_subscription_idx on public.billing_invoices (stripe_subscription_id);
create index billing_invoices_userid_idx on public.billing_invoices (userid);

create table public.referrals (
  id              uuid primary key default gen_random_uuid(),
  -- Null once the referred person deletes their account: the row stays,
  -- so the referrer's first and second referrals stay counted.
  referred_userid uuid references public.profiles(id) on delete set null,
  referrer_userid uuid not null references public.profiles(id) on delete cascade,
  code            text not null,
  created_at      timestamptz not null default now(),
  status          text not null default 'pending',
  reason          text,
  decided_at      timestamptz,
  -- 1 = the referrer's first qualified referral, 2 = second, 3+ = later.
  rank            smallint,
  reward_months   smallint,
  constraint referrals_referred_key unique (referred_userid),
  constraint referrals_status_check check (status in ('pending', 'qualified', 'disqualified')),
  constraint referrals_not_self check (referred_userid is distinct from referrer_userid),
  constraint referrals_decided check ((status = 'pending') = (decided_at is null)),
  constraint referrals_reward_rule check (
    (status = 'qualified') = (rank is not null)
    and (rank is null or reward_months = case rank when 1 then 2 when 2 then 1 else 0 end))
);

comment on table public.referrals is
  'A post-launch signup who entered a Founding 50 member''s invite code (Payments.md 3.2, ruling 6), one per referred user. Decided on their third paid invoice: qualified (rank 1 = 2 months each, 2 = 1, later 0) or disqualified. Written only by handle_new_user() and billing_* functions. The referred user reads their own; the referrer sees totals through billing_status() (migration 90).';

create index referrals_referrer_idx on public.referrals (referrer_userid);

create table public.referral_rewards (
  id              bigint generated always as identity primary key,
  referral_id     uuid not null references public.referrals(id) on delete cascade,
  userid          uuid not null references public.profiles(id) on delete cascade,
  role            text not null,
  months          smallint not null,
  status          text not null default 'pending',
  reason          text,
  created_at      timestamptz not null default now(),
  applied_at      timestamptz,
  -- The next payment after the months were added, as Stripe set it.
  next_payment_at timestamptz,
  constraint referral_rewards_once unique (referral_id, userid),
  constraint referral_rewards_role_check check (role in ('referrer', 'referred')),
  constraint referral_rewards_months_check check (months in (1, 2)),
  constraint referral_rewards_status_check check (status in ('pending', 'applied', 'dropped')),
  constraint referral_rewards_applied check ((status = 'applied') = (applied_at is not null))
);

comment on table public.referral_rewards is
  'Free months owed to one person for one qualified referral -- recorded once (unique referral, person) and applied once in Stripe (billing_reward_applied). Written only by billing_* functions. The user reads their own (migration 90).';

create index referral_rewards_userid_idx on public.referral_rewards (userid);

-- The subscription copy gains what Settings and the emails need, all from
-- Stripe (the webhook's billing_subscription_details()).
alter table public.subscriptions
  add column stripe_schedule_id       text,
  add column next_payment_at          timestamptz,
  add column next_payment_amount      numeric(12,2),
  add column discount_ends_at         timestamptz,
  add column discount_last_payment_at timestamptz;

comment on column public.subscriptions.stripe_schedule_id is
  'The Stripe subscription schedule managing it (a founding subscription until its founding phases are done), else null (migration 90).';
comment on column public.subscriptions.next_payment_at is
  'When the next charge happens, past any free months (a trial, the founding free months, referral months), from Stripe (migration 90).';
comment on column public.subscriptions.next_payment_amount is
  'The next charge in dollars, Stripe''s figure: the founding price while discounted payments remain, else the price (migration 90).';
comment on column public.subscriptions.discount_ends_at is
  'A founding subscription: when the first regular-price payment is due (the end of the last founding_half phase), from the schedule (migration 90).';
comment on column public.subscriptions.discount_last_payment_at is
  'A founding subscription: the last payment at the founding price (migration 90).';
comment on column public.subscriptions.discount_payments_remaining is
  'A founding subscription: founding_half payments not yet made -- the claim''s count less discounted paid invoices; 0 once forfeited (migration 90).';

-- RLS: the user reads their own; nobody writes through the API.
alter table public.founding_claims  enable row level security;
alter table public.billing_invoices enable row level security;
alter table public.referrals        enable row level security;
alter table public.referral_rewards enable row level security;

create policy founding_claims_select_own on public.founding_claims
  for select to authenticated using (userid = (select auth.uid()));
create policy billing_invoices_select_own on public.billing_invoices
  for select to authenticated using (userid = (select auth.uid()));
create policy referrals_select_own on public.referrals
  for select to authenticated using (referred_userid = (select auth.uid()));
create policy referral_rewards_select_own on public.referral_rewards
  for select to authenticated using (userid = (select auth.uid()));

revoke all on table public.founding_claims  from public, anon, authenticated, service_role;
revoke all on table public.billing_invoices from public, anon, authenticated, service_role;
revoke all on table public.referrals        from public, anon, authenticated, service_role;
revoke all on table public.referral_rewards from public, anon, authenticated, service_role;
revoke all on sequence public.referral_rewards_id_seq from public, anon, authenticated, service_role;

grant select on table public.founding_claims  to authenticated;
grant select on table public.billing_invoices to authenticated;
grant select on table public.referrals        to authenticated;
grant select on table public.referral_rewards to authenticated;

-- The write guard (migration 85): no signed-in person writes these
-- without access. The webhook and the signup trigger run with no user.
do $$
declare
  t text;
begin
  foreach t in array array['founding_claims', 'billing_invoices', 'referrals', 'referral_rewards'] loop
    execute format(
      'create trigger %I before insert or update or delete on public.%I for each statement execute function public.refuse_write_without_access()',
      'trg_' || t || '_requires_access', t);
  end loop;
end
$$;

-- Email kinds: the two Build B adds.
alter table public.billing_emails drop constraint billing_emails_kind_check;
alter table public.billing_emails add constraint billing_emails_kind_check check (kind in (
  'enrolled', 'cancel_scheduled', 'trial_ending',
  'launch_window_14', 'launch_window_3',
  'retention_30', 'retention_7',
  'discount_ending', 'referral_reward',
  'dispute', 'duplicate_subscription'));


-- ---------------------------------------------------------------------
-- 2. Is billing live? (the signup form's friend's-code field)
-- ---------------------------------------------------------------------
create function public.billing_live()
returns boolean
language sql
stable
security definer
set search_path to ''
as $$
  select coalesce((select l.live_at is not null and now() >= l.live_at
                     from public.billing_launch l where l.id), false);
$$;

comment on function public.billing_live() is
  'Whether billing is live on this project (live_at set and passed). Public: the signup form asks a friend''s invite code only once it is (migration 90).';

revoke all on function public.billing_live() from public, anon, authenticated, service_role;
grant execute on function public.billing_live() to anon, authenticated;


-- ---------------------------------------------------------------------
-- 3. The friend's code at signup (ruling 6)
-- ---------------------------------------------------------------------
-- An invite code as typed: spaces out, upper case. The same rule as
-- submit_beta_application() and lib/betaApplication.ts.
create function public.normalise_invite_code(p_code text)
returns text
language sql
immutable
set search_path to ''
as $$
  select nullif(left(upper(regexp_replace(coalesce(p_code, ''), '[[:space:]]', '', 'g')), 40), '');
$$;

revoke all on function public.normalise_invite_code(text) from public, anon, authenticated, service_role;

-- handle_new_user(): migration 84's body, plus the referral. Recording it
-- can never fail a signup: any error is a warning and no referral.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_tries    int := 0;
  v_code     text;
  v_referrer uuid;
begin
  loop
    begin
      insert into public.profiles (id, first_name, last_name, username, phone, preferred_name, lastlogin, invite_code)
      values (
        new.id,
        coalesce(new.raw_user_meta_data ->> 'first_name', ''),
        coalesce(new.raw_user_meta_data ->> 'last_name',  ''),
        nullif(new.raw_user_meta_data ->> 'username', ''),
        coalesce(nullif(new.raw_user_meta_data ->> 'phone', ''), new.phone),
        nullif(btrim(new.raw_user_meta_data ->> 'preferred_name'), ''),
        null,
        public.new_invite_code()
      );
      exit;
    exception when unique_violation then
      v_tries := v_tries + 1;
      if v_tries >= 10 then raise; end if;
    end;
  end loop;

  insert into public.settings (userid) values (new.id);

  begin
    perform public.seed_default_categories(new.id);
  exception when others then
    raise warning 'seed_default_categories failed for user %: %', new.id, sqlerrm;
  end;

  -- A friend's code (Payments.md 3.2): only after launch, only a Founding
  -- 50 member's. Anything else is ignored without comment (ruling 6).
  begin
    v_code := public.normalise_invite_code(new.raw_user_meta_data ->> 'referral_code');
    if v_code is not null and public.billing_live() then
      select p.id into v_referrer
        from public.profiles p
        join public.founding_members m on m.userid = p.id
       where p.invite_code = v_code;
      if v_referrer is not null and v_referrer <> new.id then
        insert into public.referrals (referred_userid, referrer_userid, code)
        values (new.id, v_referrer, v_code);
      end if;
    end if;
  exception when others then
    raise warning 'referral not recorded for user %: %', new.id, sqlerrm;
  end;

  return new;
end;
$$;

revoke all on function public.handle_new_user() from public, anon, authenticated, service_role;


-- ---------------------------------------------------------------------
-- 4. The founding offer: THE rule
-- ---------------------------------------------------------------------
create function public.billing_founding_offer(p_userid uuid, p_now timestamptz)
returns text
language plpgsql
stable
security definer
set search_path to ''
as $$
declare
  v_live timestamptz;
begin
  select l.live_at into v_live from public.billing_launch l where l.id;
  if v_live is null or p_now < v_live then
    return 'not_live';
  end if;
  if not exists (select 1 from public.founding_members m where m.userid = p_userid) then
    return 'not_member';
  end if;
  if exists (select 1 from public.founding_claims c where c.userid = p_userid) then
    return 'claimed';
  end if;
  if p_now >= v_live + make_interval(days => public.billing_launch_window_days()) then
    return 'window_closed';
  end if;
  if exists (select 1 from public.subscriptions s
              where s.userid = p_userid
                and s.status in ('trialing', 'active', 'past_due', 'unpaid', 'incomplete', 'paused')) then
    return 'subscribed';
  end if;
  return 'eligible';
end
$$;

comment on function public.billing_founding_offer(uuid, timestamptz) is
  'THE founding-offer rule (Payments.md 3.1, migration 90): eligible only for a Founding 50 member with no claim ever, within 30 days of live_at (billing_launch_window_days), with no live subscription. Else not_live, not_member, claimed, window_closed or subscribed. Internal: billing_status() and the webhook''s billing_founding_begin() call it.';

revoke all on function public.billing_founding_offer(uuid, timestamptz) from public, anon, authenticated, service_role;

-- Founding payments not yet made: the claim's count less the discounted
-- paid invoices; 0 once forfeited; null for a subscription that isn't
-- founding.
create function public.billing_discount_remaining(p_subscription_id text)
returns integer
language sql
stable
security definer
set search_path to ''
as $$
  select case when c.forfeited_at is not null then 0
              else greatest(c.discount_payments - (
                     select count(*) from public.billing_invoices i
                      where i.stripe_subscription_id = p_subscription_id
                        and i.discounted and i.amount_paid > 0), 0)::integer
         end
    from public.founding_claims c
   where c.stripe_subscription_id = p_subscription_id;
$$;

revoke all on function public.billing_discount_remaining(text) from public, anon, authenticated, service_role;


-- ---------------------------------------------------------------------
-- 5. The webhook's founding functions (service_role only)
-- ---------------------------------------------------------------------

-- A setup-mode founding Checkout completed: claim before the schedule is
-- created. 'new' -- create it; 'same' or 'same:<schedule id>' -- this
-- session's claim already exists (a retried event): create it with the
-- same idempotency key, or not at all; anything else is a refusal
-- (not_live, not_member, claimed, window_closed, subscribed). The offer is
-- judged at p_at, when the person agreed (the Checkout Session's created).
create function public.billing_founding_begin(p_userid uuid, p_session_id text, p_plan text, p_at timestamptz)
returns text
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_claim public.founding_claims;
  v_offer text;
begin
  if not exists (select 1 from public.profiles p where p.id = p_userid) then
    return 'no_user';
  end if;
  select * into v_claim from public.founding_claims c where c.userid = p_userid for update;
  if found then
    if v_claim.checkout_session_id = p_session_id then
      return 'same' || coalesce(':' || v_claim.stripe_schedule_id, '');
    end if;
    return 'claimed';
  end if;

  v_offer := public.billing_founding_offer(p_userid, p_at);
  if v_offer <> 'eligible' then
    return v_offer;
  end if;

  insert into public.founding_claims (userid, plan, checkout_session_id, discount_payments)
  values (p_userid, p_plan, p_session_id, case p_plan when 'monthly' then 6 else 1 end)
  on conflict (userid) do nothing;
  if not found then
    -- Another event for this user claimed it a moment ago.
    return 'claimed';
  end if;
  return 'new';
end
$$;

-- The schedule exists: record it, and mark the subscription founding.
create function public.billing_founding_claimed(p_userid uuid, p_session_id text, p_subscription_id text, p_schedule_id text)
returns text
language plpgsql
security definer
set search_path to ''
as $$
begin
  update public.founding_claims c
     set stripe_subscription_id = p_subscription_id,
         stripe_schedule_id = p_schedule_id
   where c.userid = p_userid and c.checkout_session_id = p_session_id;
  if not found then
    return 'no_claim';
  end if;
  update public.subscriptions s
     set founding = true,
         stripe_schedule_id = coalesce(s.stripe_schedule_id, p_schedule_id),
         discount_payments_remaining = public.billing_discount_remaining(p_subscription_id),
         updated_at = now()
   where s.stripe_subscription_id = p_subscription_id;
  return 'claimed';
end
$$;

-- The schedule could not be created: give the claim back, so the person
-- can enroll again. Only a claim with no subscription yet.
create function public.billing_founding_abandon(p_userid uuid, p_session_id text)
returns text
language sql
security definer
set search_path to ''
as $$
  with d as (
    delete from public.founding_claims c
     where c.userid = p_userid and c.checkout_session_id = p_session_id
       and c.stripe_subscription_id is null
    returning 1)
  select case when exists (select 1 from d) then 'abandoned' else 'kept' end;
$$;


-- ---------------------------------------------------------------------
-- 6. The subscription sync: founding, forfeit, referral endings
-- ---------------------------------------------------------------------
-- Migration 87's body, plus:
--   - founding: the subscription is the user's unforfeited claim's (or the
--     claim's subscription isn't known yet: a claim is written just before
--     its schedule is created, so its subscription.created can arrive
--     first). Its enrollment email is queued by
--     billing_subscription_details(), which has the founding figures.
--   - forfeit: a founding subscription that ends (canceled or
--     incomplete_expired: customer.subscription.deleted) records
--     forfeited_at on itself and its claim (section 3.3).
--   - a referred user's subscription that ends before their referral is
--     decided disqualifies it.
create or replace function public.billing_sync_subscription(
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
  v_uid      uuid;
  v_prev     public.subscriptions%rowtype;
  v_ends     timestamptz;
  v_founding boolean := false;
  v_ended    boolean := p_status in ('canceled', 'incomplete_expired');
  v_existed  boolean;
begin
  select p.id into v_uid from public.profiles p where p.id = p_userid;
  if v_uid is null then
    select c.userid into v_uid from public.billing_customers c where c.stripe_customer_id = p_customer_id;
  end if;
  if v_uid is null then
    return 'no_user';
  end if;

  select * into v_prev from public.subscriptions s where s.stripe_subscription_id = p_subscription_id for update;
  v_existed := found;
  if v_existed and v_prev.last_event_created > p_event_created then
    return 'stale';
  end if;

  -- Founding: this subscription is the claim's. Link it if the claim
  -- hasn't recorded its subscription yet -- only a subscription starting
  -- now (the schedule's first phase is a trial), never an old one's late
  -- event.
  if p_status = 'trialing' and (not v_existed or v_prev.founding) then
    update public.founding_claims c
       set stripe_subscription_id = p_subscription_id
     where c.userid = v_uid and c.stripe_subscription_id is null and c.forfeited_at is null;
  end if;
  select true into v_founding from public.founding_claims c
   where c.userid = v_uid and c.stripe_subscription_id = p_subscription_id;
  v_founding := coalesce(v_founding, false);

  begin
    insert into public.subscriptions as s (
      stripe_subscription_id, userid, stripe_customer_id, status, plan, amount,
      trial_end, current_period_end, cancel_at_period_end, cancel_at, canceled_at,
      ended_at, last_event_created, founding)
    values (
      p_subscription_id, v_uid, p_customer_id, p_status, p_plan, p_amount,
      p_trial_end, p_current_period_end, coalesce(p_cancel_at_period_end, false), p_cancel_at, p_canceled_at,
      p_ended_at, p_event_created, v_founding)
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
      founding             = s.founding or excluded.founding,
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

  -- The customer, if checkout.session.completed hasn't linked one
  -- (migration 87). Never replaces a link already made.
  if p_customer_id is not null then
    insert into public.billing_customers (userid, stripe_customer_id)
    values (v_uid, p_customer_id)
    on conflict do nothing;
  end if;

  -- Forfeit: the founding subscription ended (section 3.3). Never undone.
  if v_ended and v_founding then
    update public.subscriptions s
       set forfeited_at = coalesce(s.forfeited_at, p_ended_at, p_event_created),
           discount_payments_remaining = 0
     where s.stripe_subscription_id = p_subscription_id;
    update public.founding_claims c
       set forfeited_at = coalesce(c.forfeited_at, p_ended_at, p_event_created)
     where c.stripe_subscription_id = p_subscription_id;
  end if;

  -- A referred friend's subscription ended before their third paid month.
  if v_ended or p_status = 'unpaid' then
    update public.referrals r
       set status = 'disqualified',
           reason = 'subscription ended before the third paid invoice',
           decided_at = now()
     where r.referred_userid = v_uid and r.status = 'pending';
  end if;

  -- Enrollment complete: the first time this subscription is seen live.
  -- A founding one is queued with its schedule by
  -- billing_subscription_details().
  if p_status in ('trialing', 'active') and not v_founding then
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

-- What Settings and the emails need beyond the subscription itself, all
-- read from Stripe by the webhook: the schedule, the next charge past any
-- free months, Stripe's figure for it, and a founding subscription's
-- discount dates. Called after every sync that wasn't stale, and after a
-- reward is applied. Queues a founding subscription's enrollment email,
-- with its schedule, the first time it is seen live.
create function public.billing_subscription_details(
  p_subscription_id     text,
  p_schedule_id         text,
  p_next_payment_at     timestamptz,
  p_next_payment_amount numeric,
  p_discount_ends_at    timestamptz,
  p_discount_last_at    timestamptz
)
returns text
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_sub   public.subscriptions;
  v_claim public.founding_claims;
begin
  update public.subscriptions s
     set stripe_schedule_id       = p_schedule_id,
         next_payment_at          = p_next_payment_at,
         next_payment_amount      = p_next_payment_amount,
         discount_ends_at         = case when s.founding and s.forfeited_at is null then p_discount_ends_at end,
         discount_last_payment_at = case when s.founding and s.forfeited_at is null then p_discount_last_at end,
         discount_payments_remaining = case when s.founding then public.billing_discount_remaining(s.stripe_subscription_id) end,
         updated_at = now()
   where s.stripe_subscription_id = p_subscription_id
  returning * into v_sub;
  if not found then
    return 'unknown';
  end if;

  if v_sub.founding and v_sub.status in ('trialing', 'active') and p_next_payment_at is not null then
    select * into v_claim from public.founding_claims c where c.stripe_subscription_id = p_subscription_id;
    insert into public.billing_emails (userid, kind, ref, payload)
    values (v_sub.userid, 'enrolled', p_subscription_id,
            jsonb_build_object('plan', v_sub.plan, 'founding', true,
                               'first_charge_at', p_next_payment_at,
                               'amount', p_next_payment_amount,
                               'regular_amount', v_sub.amount,
                               'discount_payments', v_claim.discount_payments,
                               'discount_ends_at', p_discount_ends_at))
    on conflict on constraint billing_emails_once do nothing;
  end if;
  return 'recorded';
end
$$;


-- ---------------------------------------------------------------------
-- 7. Paid invoices, and the referral decision
-- ---------------------------------------------------------------------

-- Whether a user has an active subscription in the referral sense: running
-- (trialing or active), no payment failing, not cancelling.
create function public.billing_referral_active(p_userid uuid)
returns boolean
language sql
stable
security definer
set search_path to ''
as $$
  select exists (
    select 1 from public.subscriptions s
     where s.userid = p_userid
       and s.status in ('trialing', 'active')
       and s.payment_failed_at is null
       and not s.cancel_at_period_end
       and s.cancel_at is null);
$$;

revoke all on function public.billing_referral_active(uuid) from public, anon, authenticated, service_role;

-- The rewards still to apply for one referral, each with the subscription
-- that receives the months. A person with no live subscription any more
-- can't receive them: that reward is dropped, with the reason.
create function public.billing_pending_rewards(p_referral_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_r   record;
  v_sub text;
  v_out jsonb := '[]'::jsonb;
begin
  for v_r in select w.* from public.referral_rewards w
              where w.referral_id = p_referral_id and w.status = 'pending'
              order by w.id for update loop
    select s.stripe_subscription_id into v_sub from public.subscriptions s
     where s.userid = v_r.userid and s.status in ('trialing', 'active', 'past_due')
     order by s.created_at desc limit 1;
    if v_sub is null then
      update public.referral_rewards
         set status = 'dropped', reason = 'no live subscription to add the months to'
       where id = v_r.id;
      continue;
    end if;
    v_out := v_out || jsonb_build_object('id', v_r.id, 'userid', v_r.userid, 'months', v_r.months,
                                         'role', v_r.role, 'subscription', v_sub);
  end loop;
  return v_out;
end
$$;

-- invoice.paid: record the invoice once, and decide a pending referral on
-- the referred subscription's third paid invoice. Returns
--   {"status": "unknown"}                  no such subscription yet: the
--                                          webhook syncs it, then calls again
--   {"status": "recorded" | "repeat", "rewards": [...]}
-- "repeat" when this invoice was already recorded: the paid count can't
-- move, but rewards still pending (a retried event whose Stripe call
-- failed) are returned again.
create function public.billing_invoice_paid(
  p_invoice_id      text,
  p_subscription_id text,
  p_amount_paid     numeric,
  p_discounted      boolean,
  p_paid_at         timestamptz
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_sub      public.subscriptions;
  v_status   text := 'recorded';
  v_ref      public.referrals;
  v_paid     integer;
  v_rank     integer;
  v_months   integer;
begin
  select * into v_sub from public.subscriptions s where s.stripe_subscription_id = p_subscription_id;
  if not found then
    return jsonb_build_object('status', 'unknown');
  end if;

  insert into public.billing_invoices (stripe_invoice_id, stripe_subscription_id, userid, amount_paid, discounted, paid_at)
  values (p_invoice_id, p_subscription_id, v_sub.userid, p_amount_paid, coalesce(p_discounted, false), p_paid_at)
  on conflict (stripe_invoice_id) do nothing;
  if not found then
    v_status := 'repeat';
  end if;

  if v_sub.founding then
    update public.subscriptions s
       set discount_payments_remaining = public.billing_discount_remaining(p_subscription_id)
     where s.stripe_subscription_id = p_subscription_id;
  end if;

  select * into v_ref from public.referrals r where r.referred_userid = v_sub.userid for update;
  if not found then
    return jsonb_build_object('status', v_status, 'rewards', '[]'::jsonb);
  end if;

  if v_ref.status = 'pending' then
    -- Paid months on THIS subscription: trial and $0 invoices never count.
    -- A failed payment or an ended subscription has already disqualified
    -- the referral, so every one counted is consecutive.
    select count(*) into v_paid from public.billing_invoices i
     where i.stripe_subscription_id = p_subscription_id and i.amount_paid > 0;

    if v_paid >= 3 then
      -- One referrer's referrals are ranked one at a time.
      perform pg_advisory_xact_lock(hashtext('sorrel-referrer:' || v_ref.referrer_userid::text));

      if not public.billing_referral_active(v_sub.userid) then
        update public.referrals
           set status = 'disqualified', reason = 'the referred subscription was not active at the third paid invoice',
               decided_at = now()
         where id = v_ref.id;
      elsif not public.billing_referral_active(v_ref.referrer_userid) then
        update public.referrals
           set status = 'disqualified', reason = 'the referrer had no active subscription at the third paid invoice',
               decided_at = now()
         where id = v_ref.id;
      else
        select count(*) + 1 into v_rank from public.referrals r
         where r.referrer_userid = v_ref.referrer_userid and r.status = 'qualified';
        v_months := case v_rank when 1 then 2 when 2 then 1 else 0 end;
        update public.referrals
           set status = 'qualified', rank = v_rank, reward_months = v_months, decided_at = now(),
               reason = case when v_months = 0 then 'qualified after two rewarded referrals: no reward' end
         where id = v_ref.id;
        if v_months > 0 then
          insert into public.referral_rewards (referral_id, userid, role, months) values
            (v_ref.id, v_ref.referrer_userid, 'referrer', v_months),
            (v_ref.id, v_sub.userid, 'referred', v_months)
          on conflict on constraint referral_rewards_once do nothing;
        end if;
      end if;
    end if;
  end if;

  return jsonb_build_object('status', v_status, 'rewards', public.billing_pending_rewards(v_ref.id));
end
$$;

-- invoice.payment_failed / invoice.paid (migration 89's body), plus: a
-- failed payment before a referral is decided disqualifies it.
create or replace function public.billing_invoice_event(
  p_subscription_id text,
  p_paid            boolean,
  p_event_created   timestamptz,
  p_amount_due      numeric,
  p_invoice_created timestamptz
)
returns text
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_uid uuid;
begin
  update public.subscriptions s
     set payment_failed_at     = case when p_paid then null else p_event_created end,
         missed_payment_amount = case when p_paid then null
                                      when s.missed_payment_due is null then p_amount_due
                                      else s.missed_payment_amount end,
         missed_payment_due    = case when p_paid then null
                                      else coalesce(s.missed_payment_due, p_invoice_created) end,
         updated_at = now()
   where s.stripe_subscription_id = p_subscription_id
     and (s.payment_failed_at is null or s.payment_failed_at <= p_event_created)
  returning s.userid into v_uid;
  if v_uid is null then
    return 'unknown';
  end if;

  if not p_paid then
    update public.referrals r
       set status = 'disqualified', reason = 'a payment failed before the third paid invoice', decided_at = now()
     where r.referred_userid = v_uid and r.status = 'pending';
  end if;
  return 'recorded';
end
$$;

-- The months are in Stripe: record it once, with the next payment Stripe
-- now shows, and queue the email.
create function public.billing_reward_applied(p_reward_id bigint, p_subscription_id text, p_next_payment_at timestamptz)
returns text
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_w public.referral_rewards;
begin
  update public.referral_rewards w
     set status = 'applied', applied_at = now(), next_payment_at = p_next_payment_at, reason = null
   where w.id = p_reward_id and w.status = 'pending'
  returning * into v_w;
  if not found then
    return 'already';
  end if;
  insert into public.billing_emails (userid, kind, ref, payload)
  values (v_w.userid, 'referral_reward', v_w.id::text,
          jsonb_build_object('months', v_w.months, 'role', v_w.role,
                             'subscription', p_subscription_id,
                             'next_payment_at', p_next_payment_at))
  on conflict on constraint billing_emails_once do nothing;
  return 'applied';
end
$$;

create function public.billing_reward_dropped(p_reward_id bigint, p_reason text)
returns text
language sql
security definer
set search_path to ''
as $$
  with u as (
    update public.referral_rewards w
       set status = 'dropped', reason = left(p_reason, 200)
     where w.id = p_reward_id and w.status = 'pending'
    returning 1)
  select case when exists (select 1 from u) then 'dropped' else 'already' end;
$$;

do $$
declare
  f text;
begin
  foreach f in array array[
    'public.billing_founding_begin(uuid, text, text, timestamptz)',
    'public.billing_founding_claimed(uuid, text, text, text)',
    'public.billing_founding_abandon(uuid, text)',
    'public.billing_subscription_details(text, text, timestamptz, numeric, timestamptz, timestamptz)',
    'public.billing_pending_rewards(uuid)',
    'public.billing_invoice_paid(text, text, numeric, boolean, timestamptz)',
    'public.billing_reward_applied(bigint, text, timestamptz)',
    'public.billing_reward_dropped(bigint, text)'] loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end
$$;

comment on function public.billing_founding_begin(uuid, text, text, timestamptz) is
  'The webhook, on a completed founding (setup-mode) Checkout: claims the founding schedule for the user if billing_founding_offer() allows it at p_at, once per user ever. new, same[:<schedule>] (a retried event), or the refusal (migration 90).';
comment on function public.billing_invoice_paid(text, text, numeric, boolean, timestamptz) is
  'The webhook, on invoice.paid: records the paid invoice once, and on a referred subscription''s third paid invoice (amount > 0) decides the referral -- qualified with 2, 1 or 0 months by rank if both people are active, else disqualified. Returns the rewards still to apply in Stripe (migration 90).';
comment on function public.billing_reward_applied(bigint, text, timestamptz) is
  'Records once that a reward''s months were added in Stripe, with the next payment date Stripe now shows, and queues the referral email (migration 90).';


-- ---------------------------------------------------------------------
-- 8. billing_status(): the founding offer and payments, referral months
-- ---------------------------------------------------------------------
drop function public.billing_status();

create function public.billing_status()
returns table (
  state                       text,
  live_at                     timestamptz,
  window_ends_at              timestamptz,
  plan                        text,
  status                      text,
  amount                      numeric,
  trial_end                   timestamptz,
  current_period_end          timestamptz,
  cancel_at_period_end        boolean,
  cancel_at                   timestamptz,
  payment_failed              boolean,
  stripe_subscription_id      text,
  stripe_customer_id          text,
  ended_at                    timestamptz,
  deletion_on                 date,
  missed_payment_amount       numeric,
  missed_payment_due          timestamptz,
  founding_offer              text,
  founding_offer_ends_at      timestamptz,
  founding                    boolean,
  founding_scheduled          boolean,
  forfeited_at                timestamptz,
  discount_payments_total     integer,
  discount_payments_remaining integer,
  discount_ends_at            timestamptz,
  discount_last_payment_at    timestamptz,
  next_payment_at             timestamptz,
  next_payment_amount         numeric,
  referral_months_earned      integer,
  referral_months_pending     integer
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
         public.billing_deletion_day(me.uid, now()),
         sub.missed_payment_amount,
         sub.missed_payment_due,
         public.billing_founding_offer(me.uid, now()),
         case when l.live_at is not null
              then l.live_at + make_interval(days => public.billing_launch_window_days()) end,
         coalesce(sub.founding, false),
         sub.stripe_schedule_id is not null,
         sub.forfeited_at,
         fc.discount_payments::integer,
         case when sub.founding then public.billing_discount_remaining(sub.stripe_subscription_id) end,
         sub.discount_ends_at,
         sub.discount_last_payment_at,
         sub.next_payment_at,
         sub.next_payment_amount,
         (select coalesce(sum(w.months), 0)::integer from public.referral_rewards w
           where w.userid = me.uid and w.status = 'applied'),
         (select coalesce(sum(w.months), 0)::integer from public.referral_rewards w
           where w.userid = me.uid and w.status = 'pending')
    from me
    cross join st
    cross join public.billing_launch l
    join auth.users u on u.id = me.uid
    left join sub on true
    left join public.billing_customers c on c.userid = me.uid
    left join public.founding_claims fc on fc.stripe_subscription_id = sub.stripe_subscription_id
   where l.id;
$$;

comment on function public.billing_status() is
  'The caller''s billing state in one row: the access state, live_at, the launch window''s end, their latest subscription (live first), a failed payment, their Stripe customer, when access ended and the deletion day (migrations 85, 89); and (migration 90) the founding offer (billing_founding_offer) and when it closes, whether the subscription is founding and schedule-managed, its forfeit, founding payments in all and left, the discount''s dates, the next payment past any free months with Stripe''s figure, and referral months applied and pending. Read-only; scoped to auth.uid().';

revoke all on function public.billing_status() from public, anon, authenticated, service_role;
grant execute on function public.billing_status() to authenticated;


-- ---------------------------------------------------------------------
-- 9. Emails: still true, the words, the daily job
-- ---------------------------------------------------------------------
create or replace function public.billing_email_still_true(p_email public.billing_emails, p_now timestamptz)
returns text
language plpgsql
stable
security definer
set search_path to ''
as $$
declare
  v_p     jsonb := p_email.payload;
  v_sub   public.subscriptions;
  v_state text;
  v_live  timestamptz;
  v_w     public.referral_rewards;
begin
  if p_email.kind in ('enrolled', 'dispute', 'duplicate_subscription') then
    return null;
  end if;

  if p_email.kind in ('cancel_scheduled', 'trial_ending', 'discount_ending', 'referral_reward') then
    select * into v_sub from public.subscriptions s
     where s.stripe_subscription_id = case p_email.kind
             when 'referral_reward' then v_p ->> 'subscription'
             else split_part(p_email.ref, ':', 1) end
       and s.userid = p_email.userid;
    if not found then
      return 'the subscription is gone';
    end if;
    if v_sub.status not in ('trialing', 'active', 'past_due') then
      return 'the subscription has ended';
    end if;

    if p_email.kind = 'cancel_scheduled' then
      if coalesce(v_sub.cancel_at,
                  case when v_sub.cancel_at_period_end then v_sub.current_period_end end) is null then
        return 'cancel undone';
      end if;
      if coalesce(v_sub.cancel_at,
                  case when v_sub.cancel_at_period_end then v_sub.current_period_end end)
         <> (v_p ->> 'ends_at')::timestamptz then
        return 'now ends on another date';
      end if;
      return null;
    end if;

    if p_email.kind = 'trial_ending' then
      if v_sub.status <> 'trialing' then
        return 'no longer trialing';
      end if;
      if v_sub.cancel_at_period_end or v_sub.cancel_at is not null then
        return 'cancelling: no first payment';
      end if;
      if coalesce(v_sub.next_payment_at, v_sub.trial_end) is distinct from (v_p ->> 'trial_end')::timestamptz then
        return 'the trial now ends on another date';
      end if;
      if coalesce(v_sub.next_payment_amount, v_sub.amount) is distinct from (v_p ->> 'amount')::numeric
         or v_sub.plan is distinct from (v_p ->> 'plan') then
        return 'the plan or amount changed';
      end if;
      return null;
    end if;

    if p_email.kind = 'discount_ending' then
      if not v_sub.founding or v_sub.forfeited_at is not null then
        return 'no founding discount';
      end if;
      if v_sub.cancel_at_period_end or v_sub.cancel_at is not null then
        return 'cancelling';
      end if;
      if v_sub.discount_ends_at is distinct from (v_p ->> 'ends_at')::timestamptz then
        return 'the discount now ends on another date';
      end if;
      return null;
    end if;

    -- referral_reward
    select * into v_w from public.referral_rewards w where w.id = p_email.ref::bigint and w.userid = p_email.userid;
    if not found or v_w.status <> 'applied' then
      return 'the reward is not applied';
    end if;
    if v_sub.cancel_at_period_end or v_sub.cancel_at is not null then
      return 'cancelling';
    end if;
    if v_sub.next_payment_at is distinct from (v_p ->> 'next_payment_at')::timestamptz then
      return 'the next payment is now on another date';
    end if;
    return null;
  end if;

  if p_email.kind in ('launch_window_14', 'launch_window_3') then
    v_state := public.billing_access_state(p_email.userid, p_now);
    if v_state <> 'launch_window' then
      return 'no longer in the launch window (' || v_state || ')';
    end if;
    select l.live_at into v_live from public.billing_launch l where l.id;
    if v_live + make_interval(days => public.billing_launch_window_days())
       is distinct from (v_p ->> 'window_ends_at')::timestamptz then
      return 'the window now ends on another date';
    end if;
    return null;
  end if;

  if p_email.kind in ('retention_30', 'retention_7') then
    v_state := public.billing_access_state(p_email.userid, p_now);
    if v_state not in ('ended', 'needs_plan') then
      return 'access is back (' || v_state || ')';
    end if;
    if public.billing_deletion_day(p_email.userid, p_now)
       is distinct from (v_p ->> 'deletion_on')::date then
      return 'the deletion day changed';
    end if;
    return null;
  end if;

  return 'no check for this kind';
end
$$;

comment on function public.billing_email_still_true(public.billing_emails, timestamptz) is
  'Null while a queued billing email''s claim still holds, else the reason it doesn''t; read by billing_emails_run() just before sending. enrolled and the operator alerts always hold; discount_ending holds while the founding discount is active and still ends then; referral_reward while the reward is applied and the next payment is still on that date; a kind with no check never does (migrations 88, 90).';


create or replace function public.billing_email_text(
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
  v_reg   text;
  v_per   text;
  v_d1    text;
  v_d2    text;
  v_n     integer;
  v_months text;
begin
  -- A name Postgres doesn't know means UTC (CLAUDE.md "Timezone").
  if not exists (select 1 from pg_catalog.pg_timezone_names where name = v_tz) then
    v_tz := 'UTC';
  end if;

  v_amt := '$' || to_char((p_payload ->> 'amount')::numeric, 'FM999,990.00');
  v_reg := '$' || to_char((p_payload ->> 'regular_amount')::numeric, 'FM999,990.00');
  v_per := case p_payload ->> 'plan' when 'annual' then 'year' else 'month' end;

  if p_kind = 'enrolled' and (p_payload ->> 'founding')::boolean then
    v_d1 := to_char((p_payload ->> 'first_charge_at')::timestamptz at time zone v_tz, 'FMMonth FMDD, YYYY');
    v_d2 := to_char((p_payload ->> 'discount_ends_at')::timestamptz at time zone v_tz, 'FMMonth YYYY');
    v_n  := (p_payload ->> 'discount_payments')::integer;
    subject := 'You''re all set with Sorrel';
    body := 'Your Founding 50 subscription is set up.' || E'\n\n'
      || 'What you''ll pay' || E'\n'
      || '- Today: $0' || E'\n'
      || '- 3 free months, until ' || v_d1 || E'\n'
      || case when p_payload ->> 'plan' = 'annual'
              then '- Then ' || v_amt || ' for your first year (charged ' || v_d1 || ')' || E'\n'
                || '- Then ' || v_reg || ' / year' || E'\n\n'
              else '- Then ' || v_amt || ' / month for your next ' || v_n || ' payments, until ' || v_d2 || E'\n'
                || '- Then ' || v_reg || ' / month' || E'\n\n' end
      || 'Cancel any time before ' || v_d1 || ' in Settings > Billing and you won''t be charged.' || E'\n\n'
      || 'Manage or cancel: ' || v_site || '/settings#billing' || E'\n'
      || 'Founding 50 terms: ' || v_site || '/beta/terms' || E'\n'
      || 'Terms of Service: ' || v_site || '/terms';

  elsif p_kind = 'enrolled' then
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
    if (p_payload ->> 'founding')::boolean then
      v_n := (p_payload ->> 'discount_payments')::integer;
      body := 'Your free months with Sorrel end on ' || v_d1 || '. Your first payment, ' || v_amt
        || ', is on that day'
        || case when p_payload ->> 'plan' = 'annual'
                then ': your first year at your founding price. Then ' || v_reg || ' / year.'
                else ': the first of ' || v_n || ' at your founding price. Then ' || v_reg || ' / month.' end
        || E'\n\n'
        || 'To cancel before then, go to Settings > Billing: ' || v_site || '/settings#billing';
    else
      body := 'Your free time with Sorrel ends on ' || v_d1 || '. Your first payment, ' || v_amt
        || ', is on that day, then ' || v_amt || ' / ' || v_per || '.' || E'\n\n'
        || 'To cancel before then, go to Settings > Billing: ' || v_site || '/settings#billing';
    end if;

  elsif p_kind = 'discount_ending' then
    v_d1 := to_char((p_payload ->> 'last_at')::timestamptz at time zone v_tz, 'FMMonth FMDD, YYYY');
    v_d2 := to_char((p_payload ->> 'ends_at')::timestamptz at time zone v_tz, 'FMMonth FMDD, YYYY');
    subject := 'Your Sorrel founding price ends on ' || v_d2;
    body := 'Your founding price covers your payments up to ' || v_d1 || '. From ' || v_d2 || ' it''s '
      || v_reg || ' / ' || v_per || '.' || E'\n\n'
      || 'Thank you for being one of the Founding 50.' || E'\n\n'
      || 'Manage or cancel: ' || v_site || '/settings#billing';

  elsif p_kind = 'referral_reward' then
    v_n := (p_payload ->> 'months')::integer;
    v_months := v_n || case when v_n = 1 then ' free month' else ' free months' end;
    v_d1 := to_char((p_payload ->> 'next_payment_at')::timestamptz at time zone v_tz, 'FMMonth FMDD, YYYY');
    subject := 'You''ve earned ' || v_months || ' of Sorrel';
    body := case p_payload ->> 'role'
              when 'referrer' then 'A friend you invited has made their third payment, so you''ve both earned '
              else 'You''ve made your third payment with your friend''s code, so you''ve both earned ' end
      || v_months || '. Your next payment moves to ' || v_d1 || '.' || E'\n\n'
      || 'Nothing is charged until then. See it in Settings > Billing: ' || v_site || '/settings#billing';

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
  'Subject and body of a billing email from its kind and payload, dates in the user''s zone (an unknown zone is UTC). Founding wording for enrolled and trial_ending; discount_ending and referral_reward (migration 90). Operator alerts carry ids, counts and amounts only (migration 85).';

revoke all on function public.billing_email_text(text, jsonb, text) from public, anon, authenticated, service_role;


-- The daily job: migration 85's body, with
--   - the first-payment reminder on the NEXT PAYMENT (past every free
--     month: founding, referral), with Stripe's amount for it (the
--     founding price), only before any payment has been made -- referral
--     months after paying aren't a "first payment";
--   - the founding discount's end, 14 days before (section 5).
create or replace function public.billing_daily_run(p_now timestamptz)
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

    if v_state = 'subscribed' then
      -- A long free period (the founding 3 months): Sorrel's own reminder
      -- 14 days before the first charge. A regular 14-day trial is covered
      -- by the enrollment email and Stripe's 7-day reminder.
      for v_sub in
        select s.stripe_subscription_id, coalesce(s.next_payment_at, s.trial_end) as first_at,
               coalesce(s.next_payment_amount, s.amount) as first_amount, s.amount, s.plan,
               s.founding, s.forfeited_at,
               (select c.discount_payments from public.founding_claims c
                 where c.stripe_subscription_id = s.stripe_subscription_id) as discount_payments
          from public.subscriptions s
         where s.userid = v_uid and s.status = 'trialing'
           and coalesce(s.next_payment_at, s.trial_end) > p_now
           and not s.cancel_at_period_end and s.cancel_at is null
           and coalesce(s.next_payment_at, s.trial_end) - s.created_at > interval '15 days'
           and not exists (select 1 from public.billing_invoices i
                            where i.stripe_subscription_id = s.stripe_subscription_id and i.amount_paid > 0)
      loop
        if public.user_day(v_uid, v_sub.first_at) - v_today <= 14 then
          insert into public.billing_emails (userid, kind, ref, payload)
          values (v_uid, 'trial_ending', v_sub.stripe_subscription_id || ':' || extract(epoch from v_sub.first_at)::bigint,
                  jsonb_build_object('trial_end', v_sub.first_at, 'amount', v_sub.first_amount, 'plan', v_sub.plan)
                  || case when v_sub.founding and v_sub.forfeited_at is null
                          then jsonb_build_object('founding', true, 'regular_amount', v_sub.amount,
                                                  'discount_payments', v_sub.discount_payments)
                          else '{}'::jsonb end)
          on conflict on constraint billing_emails_once do nothing;
          get diagnostics v_n = row_count;
          enqueued := enqueued + v_n;
        end if;
      end loop;

      -- The founding discount ends: 14 days before the first regular
      -- payment (section 5).
      for v_sub in
        select s.stripe_subscription_id, s.discount_ends_at, s.discount_last_payment_at, s.amount, s.plan
          from public.subscriptions s
         where s.userid = v_uid and s.founding and s.forfeited_at is null
           and s.status in ('trialing', 'active', 'past_due')
           and not s.cancel_at_period_end and s.cancel_at is null
           and s.discount_ends_at > p_now
      loop
        if public.user_day(v_uid, v_sub.discount_ends_at) - v_today <= 14 then
          insert into public.billing_emails (userid, kind, ref, payload)
          values (v_uid, 'discount_ending', v_sub.stripe_subscription_id || ':' || extract(epoch from v_sub.discount_ends_at)::bigint,
                  jsonb_build_object('ends_at', v_sub.discount_ends_at, 'last_at', v_sub.discount_last_payment_at,
                                     'regular_amount', v_sub.amount, 'plan', v_sub.plan))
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
      -- days before (migration 85).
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
  'The daily billing job''s work, given the clock (migrations 85, 90): queues the launch-window reminders (14 and 3 days before), the first-payment reminder 14 days before a long free period ends (the next payment, Stripe''s amount, only before any payment), the founding discount''s end 14 days before, and the lapsed-data emails (30 and 7 days before the deletion day, 12 months after access ended in the user''s zone); deletes an ended account''s data on the day through delete_user_data(), only once its 7-day email was sent 7+ days earlier. Does nothing before live_at.';

revoke all on function public.billing_daily_run(timestamptz) from public, anon, authenticated, service_role;
