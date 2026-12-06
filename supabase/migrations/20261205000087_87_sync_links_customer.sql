-- =====================================================================
-- 87 -- The subscription sync records the customer too
--
-- Found on sorrel-dev 2026-12-05, before the test-clock runs. Only
-- checkout.session.completed wrote billing_customers, and
-- billing_status() reads the Stripe customer from there alone. A lost or
-- failed checkout event, with the customer.subscription.* events
-- arriving, left an account with a live subscription and no known
-- customer: no portal, and deleteAccountAction would have skipped the
-- Stripe cancel and deleted the account while Stripe kept charging.
--
-- billing_sync_subscription() now links the subscription's customer when
-- the user has none (never replacing a link). Otherwise unchanged from
-- migration 85; create or replace keeps its grants (service_role only).
-- The app side: deleteAccountAction also cancels the live subscription
-- by its own id (lib/actions/account.ts).
-- =====================================================================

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

  -- The customer, if checkout.session.completed hasn't linked one: a
  -- subscription event alone is then enough for the portal and for the
  -- Stripe cancel before deletion (migration 87). Never replaces a link
  -- already made.
  if p_customer_id is not null then
    insert into public.billing_customers (userid, stripe_customer_id)
    values (v_uid, p_customer_id)
    on conflict do nothing;
  end if;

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
