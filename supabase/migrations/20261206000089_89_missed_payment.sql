-- =====================================================================
-- 89 -- The missed payment, as Stripe raised it
--
-- Ruled 2026-12-06 (#23 in Build A's verification). During retries
-- (past_due) Settings -> Billing said "Next payment: $6.99 on February
-- 19" while January's $6.99 was still unpaid: it showed the period after
-- the one that failed. It now says which payment didn't go through:
-- "Your $6.99 payment on January 19 didn't go through." -- the invoice's
-- own amount and the day it was raised, in the person's zone.
--
-- payment_failed_at can't name it: every retry's failure overwrites it.
-- So the failed invoice's figures are stored beside it:
--
--   missed_payment_amount  the invoice's amount due, dollars
--   missed_payment_due     when the invoice was raised (the renewal)
--
-- Set by the first failure of an unpaid stretch and kept through its
-- retries; cleared, with payment_failed_at, by the next paid invoice.
-- billing_invoice_event() takes them (the webhook passes them), and
-- billing_status() returns them.
-- =====================================================================

alter table public.subscriptions
  add column missed_payment_amount numeric(12,2),
  add column missed_payment_due    timestamptz;

comment on column public.subscriptions.missed_payment_amount is
  'The unpaid invoice''s amount due, in dollars, from its first failed payment until an invoice is paid (migration 89).';
comment on column public.subscriptions.missed_payment_due is
  'When the unpaid invoice was raised -- the payment the person missed -- from its first failed payment until an invoice is paid (migration 89).';


drop function public.billing_invoice_event(text, boolean, timestamptz);

create function public.billing_invoice_event(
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
     and (s.payment_failed_at is null or s.payment_failed_at <= p_event_created);
  return case when found then 'recorded' else 'unknown' end;
end
$$;

comment on function public.billing_invoice_event(text, boolean, timestamptz, numeric, timestamptz) is
  'invoice.paid / invoice.payment_failed (the webhook): a failure records when, and -- the first of an unpaid stretch -- the invoice''s amount due and when it was raised; a paid invoice clears all three. An event older than the last recorded failure is ignored (migrations 85, 89).';

revoke all on function public.billing_invoice_event(text, boolean, timestamptz, numeric, timestamptz)
  from public, anon, authenticated, service_role;
grant execute on function public.billing_invoice_event(text, boolean, timestamptz, numeric, timestamptz)
  to service_role;


-- billing_status(), with the missed payment. Its return type changes, so
-- it's dropped and recreated; unchanged otherwise (migration 85).
drop function public.billing_status();

create function public.billing_status()
returns table (
  state                  text,
  live_at                timestamptz,
  window_ends_at         timestamptz,
  plan                   text,
  status                 text,
  amount                 numeric,
  trial_end              timestamptz,
  current_period_end     timestamptz,
  cancel_at_period_end   boolean,
  cancel_at              timestamptz,
  payment_failed         boolean,
  stripe_subscription_id text,
  stripe_customer_id     text,
  ended_at               timestamptz,
  deletion_on            date,
  missed_payment_amount  numeric,
  missed_payment_due     timestamptz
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
         sub.missed_payment_due
    from me
    cross join st
    cross join public.billing_launch l
    join auth.users u on u.id = me.uid
    left join sub on true
    left join public.billing_customers c on c.userid = me.uid
   where l.id;
$$;

comment on function public.billing_status() is
  'The caller''s billing state in one row: the access state (billing_access_state), live_at, the launch window''s end (accounts older than launch), their latest subscription (live first), whether a payment failed and which one (amount, when raised), their Stripe customer, when access ended and the day lapsed data is deleted. Read-only; scoped to auth.uid() (migrations 85, 89).';

revoke all on function public.billing_status() from public, anon, authenticated, service_role;
grant execute on function public.billing_status() to authenticated;
