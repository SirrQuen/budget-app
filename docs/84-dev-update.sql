-- =====================================================================
-- DEV ONLY: bring sorrel-dev up to migration 84 as edited on 2026-12-01
--
--   npx supabase db query --remote=tztbebdzlezlhvsbylsf -f docs/84-dev-update.sql
--
-- 84 is on sorrel-dev, and the file was then edited for the gate (nothing
-- of the Founding 50 kept before founding_programme_start()). `db push`
-- never re-applies a version it has recorded, so this file applies the
-- edited statements in place. Every one is CREATE OR REPLACE with the same
-- signature, so grants and owners stay as 84 set them and dev ends with
-- exactly the functions the edited 84 creates. Production has never had
-- 84 and gets the edited file by `db push`; never run this there.
--
-- What changed in 84:
--   - founding_programme_start(): the programme's start date.
--   - record_day_opened(): records nothing before that date.
--   - submit_beta_application(): before that date neither requires nor
--     keeps where-you-heard or a friend's code; from it, as before.
--
-- It writes, so it isn't --read-only and the CLI asks: Matt runs it.
-- Its last statement reads the start back.
-- =====================================================================

begin;

create or replace function public.founding_programme_start()
returns date
language sql
immutable
set search_path to ''
as $$
  select date '2026-12-05';
$$;

comment on function public.founding_programme_start() is
  'The day the Founding 50 programme started: the deploy date of migration 84''s branch. A window starts at greatest(account created, this). lib/founding.ts PROGRAMME_START is the same date (migration 84).';

create or replace function public.record_day_opened()
returns void
language sql
security definer
set search_path to ''
as $$
  insert into public.user_activity_days (userid, day)
  select auth.uid(), current_date
   where auth.uid() is not null
     and current_date >= public.founding_programme_start()
  on conflict (userid, day) do nothing;
$$;

comment on function public.record_day_opened() is
  'Records that the caller opened Sorrel today: current_date, the user''s day inside a request (migration 40). At most one row per day; a repeat does nothing. Before founding_programme_start() it records nothing: no day is kept before the programme (and the privacy policy that covers it) starts. Called from a client effect, never a render (migration 84).';

create or replace function public.submit_beta_application(
  p_email         text,
  p_full_name     text,
  p_age_range     text,
  p_describes     text,
  p_experience    text,
  p_money_methods text[],
  p_challenge     text,
  p_want          text,
  p_availability  text,
  p_comfortable   text,
  p_frequency     text,
  p_reason        text,
  p_heard_from    text,
  p_invite_code   text,
  p_consent       boolean,
  p_website       text
)
returns void
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_email   text := lower(btrim(p_email));
  v_name    text := btrim(p_full_name);
  v_methods text[];
  v_heard   text := nullif(btrim(p_heard_from), '');
  v_code    text;
  -- The Founding 50's two questions exist from the programme's start, on
  -- current_date: UTC for anon, as lib/founding.ts foundingLive() is for a
  -- visitor with no account. Before it, neither is required or kept,
  -- whatever is sent.
  v_live    boolean := current_date >= public.founding_programme_start();
begin
  -- The honeypot, first: the normal answer, nothing stored.
  if nullif(btrim(p_website), '') is not null then
    return;
  end if;

  -- The same address rule as join_waitlist() and lib/waitlistValidation.ts.
  if v_email is null
     or char_length(v_email) > 254
     or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    raise exception 'not a plausible email address' using errcode = '22023';
  end if;

  if v_name is null or char_length(v_name) = 0 or char_length(v_name) > 100 then
    raise exception 'full name must be 1 to 100 characters' using errcode = '22023';
  end if;

  if not v_live then
    v_heard := null;
  elsif v_heard is null then
    raise exception 'where you heard about Sorrel is required' using errcode = '22023';
  end if;

  if p_consent is not true then
    raise exception 'consent is required' using errcode = '22023';
  end if;

  -- The waitlist's ceiling. Before the write, so it never depends on
  -- whether this email has already applied.
  if (select count(*) from public.beta_applications
       where updated_at > now() - interval '1 hour') >= 100 then
    raise exception 'beta_rate_limited' using errcode = 'P0001';
  end if;

  -- Order kept, repeats dropped. Codes themselves are the constraints' job.
  select coalesce(array_agg(m order by first_at), '{}')
    into v_methods
    from (select m, min(ord) as first_at
            from unnest(p_money_methods) with ordinality as u(m, ord)
           group by m) d;

  -- A friend's code, only with "A friend invited me": every space out,
  -- upper case, at most 40 characters, empty = none. Never looked up --
  -- whatever was typed is kept and nothing is said about it (ruled
  -- 2026-12-01). lib/betaApplication.ts normaliseInviteCode() is the same.
  if v_heard = 'heard_friend' then
    v_code := nullif(left(upper(regexp_replace(coalesce(p_invite_code, ''), '[[:space:]]', '', 'g')), 40), '');
  end if;

  insert into public.beta_applications as b (
    email, full_name, age_range, describes, experience, money_methods,
    challenge, want, availability, comfortable, frequency, reason,
    heard_from, invite_code_entered, consented_at
  ) values (
    v_email, v_name, p_age_range, p_describes, p_experience, v_methods,
    p_challenge, p_want, p_availability, p_comfortable, p_frequency, p_reason,
    v_heard, v_code, now()
  )
  on conflict (email) do update set
    full_name           = excluded.full_name,
    age_range           = excluded.age_range,
    describes           = excluded.describes,
    experience          = excluded.experience,
    money_methods       = excluded.money_methods,
    challenge           = excluded.challenge,
    want                = excluded.want,
    availability        = excluded.availability,
    comfortable         = excluded.comfortable,
    frequency           = excluded.frequency,
    reason              = excluded.reason,
    heard_from          = excluded.heard_from,
    invite_code_entered = excluded.invite_code_entered,
    consented_at        = excluded.consented_at,
    updated_at          = now();
end
$$;

comment on function public.submit_beta_application(text, text, text, text, text, text[], text, text, text, text, text, text, text, text, boolean, text) is
  'The only way into beta_applications (migrations 75, 84). anon only. Returns void whether the email is new or repeat (a repeat replaces that application). heard_from required from founding_programme_start() (current_date, UTC for anon), and before it neither it nor a code is kept; a friend''s invite code stored normalised and never checked. Honeypot p_website filled: returns, stores nothing. Rate limit: 100 writes per rolling hour, P0001 beta_rate_limited.';

commit;

select public.founding_programme_start() as founding_programme_start;
