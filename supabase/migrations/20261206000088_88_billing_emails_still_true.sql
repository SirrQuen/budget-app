-- =====================================================================
-- 88 -- A billing email is sent only while what it says is still true
--
-- Ruled 2026-12-06. Seen on sorrel-dev the same day: cancelling in the
-- portal queued "Your Sorrel subscription ends on December 19, 2026";
-- reactivating a minute later left it queued, and the sender (every 5
-- minutes) would have told someone whose subscription carries on that it
-- ends. The sender sent whatever was queued.
--
-- Now, at send time, every queued email re-checks its claim against the
-- rows as they are -- billing_email_still_true() -- and one that no longer
-- holds is marked not sent, with the reason, and never retried:
--
--   cancel_scheduled   the subscription is still live and still ends on
--                      that date
--   trial_ending       still trialing, same trial end, amount and plan,
--                      and not cancelling
--   launch_window_*    the account is still in the launch window, which
--                      still ends then
--   retention_*        access is still ended, and the deletion day is
--                      still that day
--   enrolled           always sent: it acknowledges what the person agreed
--                      to (Payments.md section 5), true of the moment it
--                      records. A cancel straight afterwards sends its own
--                      email. (Flagged for Matt's ruling, 2026-12-06.)
--   dispute,
--   duplicate_subscription
--                      always sent: operator alerts report an event that
--                      happened, not a state that can lapse
--
-- Any other kind is never sent ("no check for this kind"): Build B's
-- discount-ending and referral emails don't exist yet, and arrive with
-- their own checks or don't go out.
--
-- Not sent is terminal for that row (not_sent_at), so it isn't re-checked
-- every 5 minutes forever. If the same email becomes owed again -- cancel,
-- undo, cancel again for the same date -- the queuing insert would hit
-- billing_emails_once and do nothing; a trigger moves the not-sent row's
-- ref aside first, so the new one is queued and the old one stays as the
-- record of what wasn't sent.
--
-- retention_7 not sent never lets a deletion through: the daily job still
-- requires a row Resend accepted (migration 85).
-- =====================================================================

alter table public.billing_emails add column not_sent_at timestamptz;

comment on column public.billing_emails.not_sent_at is
  'Set when the sender found the email no longer true and didn''t send it (last_status says why); terminal for this row (migration 88).';

drop index public.billing_emails_unsent_idx;
create index billing_emails_unsent_idx on public.billing_emails (id)
  where sent_at is null and not_sent_at is null;


-- ---------------------------------------------------------------------
-- The check: null while the email is true, else why it isn't
-- ---------------------------------------------------------------------
create function public.billing_email_still_true(p_email public.billing_emails, p_now timestamptz)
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
begin
  if p_email.kind in ('enrolled', 'dispute', 'duplicate_subscription') then
    return null;
  end if;

  if p_email.kind in ('cancel_scheduled', 'trial_ending') then
    select * into v_sub from public.subscriptions s
     where s.stripe_subscription_id = split_part(p_email.ref, ':', 1)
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

    -- trial_ending
    if v_sub.status <> 'trialing' then
      return 'no longer trialing';
    end if;
    if v_sub.cancel_at_period_end or v_sub.cancel_at is not null then
      return 'cancelling: no first payment';
    end if;
    if v_sub.trial_end is distinct from (v_p ->> 'trial_end')::timestamptz then
      return 'the trial now ends on another date';
    end if;
    if v_sub.amount is distinct from (v_p ->> 'amount')::numeric
       or v_sub.plan is distinct from (v_p ->> 'plan') then
      return 'the plan or amount changed';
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
  'Null while a queued billing email''s claim still holds, else the reason it doesn''t; read by billing_emails_run() just before sending. enrolled and the operator alerts always hold; a kind with no check never does (migration 88).';

revoke all on function public.billing_email_still_true(public.billing_emails, timestamptz) from public, anon, authenticated, service_role;


-- ---------------------------------------------------------------------
-- Owed again: move a not-sent row's key aside so the new one is queued
-- ---------------------------------------------------------------------
create function public.billing_emails_requeue()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
begin
  update public.billing_emails e
     set ref = e.ref || '#not-sent-' || e.id
   where e.userid is not distinct from new.userid
     and e.kind = new.kind
     and e.ref = new.ref
     and e.not_sent_at is not null;
  return new;
end
$$;

comment on function public.billing_emails_requeue() is
  'BEFORE INSERT on billing_emails: an email owed again after it was not sent (cancel, undo, cancel again) gets a fresh row; the not-sent one keeps its record under ref#not-sent-<id> (migration 88).';

revoke all on function public.billing_emails_requeue() from public, anon, authenticated, service_role;

create trigger trg_billing_emails_requeue
  before insert on public.billing_emails
  for each row execute function public.billing_emails_requeue();


-- ---------------------------------------------------------------------
-- The sender, with the check. Unchanged otherwise (migration 85).
-- ---------------------------------------------------------------------
create or replace function public.billing_emails_run(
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
  v_row  public.billing_emails;
  v_resp record;
  v_to   text;
  v_tz   text;
  v_text record;
  v_req  bigint;
  v_why  text;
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

  -- Then everything unsent, up to 5 tries each, oldest first -- each only
  -- while it's still true.
  for v_row in select e.* from public.billing_emails e
              where e.sent_at is null and e.not_sent_at is null
                and e.pending_request_id is null and e.attempts < 5
              order by e.id limit 50 for update skip locked loop
    v_e := v_row;

    v_why := public.billing_email_still_true(v_row, p_now);
    if v_why is not null then
      update public.billing_emails
         set not_sent_at = p_now, last_status = 'not sent: ' || v_why
       where id = v_e.id;
      continue;
    end if;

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
  'Sends the billing emails (migrations 85, 88): settles pg_net sends in flight (2xx sets sent_at), then, for each unsent row still true by billing_email_still_true() -- one that isn''t is marked not sent with the reason -- sends to the user''s address, or to the operator for an alert, through Resend with an idempotency key, up to 5 tries. Mode ''log'' records subject and body as sent without sending. No API role may run it.';

revoke all on function public.billing_emails_run(timestamptz, text, text, text) from public, anon, authenticated, service_role;
