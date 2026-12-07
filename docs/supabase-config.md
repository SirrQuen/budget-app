# Supabase project configuration

What a database rebuilt from `supabase/migrations/` does NOT have. The
baseline is a schema dump of production; this file is everything a dump
cannot carry, so a rebuild is knowingly incomplete rather than assumed
complete. A new project, or a restore into one, needs every "set by hand"
item below re-applied.

Production project: `ybdwqyihvbokowocvlgq`.

Status: draft, 2026-10-08. Sections 1 and 2 were read from production
(read-only catalog queries via `supabase db query --remote=<ref>`). Section 3
cannot be read from the database; values there are recorded from the
dashboard with the date read, and every `TODO` is still unverified.

## 1. Outside the `public` dump, carried into the baseline explicitly

These are database objects, but `pg_dump -n public` does not include
them. The baseline adds each one as an explicit, commented statement,
copied from production.

| Item | Production value (2026-10-08) | Why the app needs it |
|---|---|---|
| Trigger on `auth.users` | `on_auth_user_created AFTER INSERT ... EXECUTE FUNCTION public.handle_new_user()`; the only non-internal trigger on that table | Signup creates profile, settings, default categories |
| Role setting | `authenticator`: `pgrst.db_pre_request = public.apply_user_timezone` | "Today" is the user's day (migration 40) |
| `bank_holidays` rows | ~110 rows | `lib/businessDays.ts`; empty table means no business-day shifts, silently |

## 2. Checked in production: nothing to carry

| Item | Production (2026-10-08) |
|---|---|
| Storage buckets | none |
| Storage policies | none (only Supabase's own triggers on `storage.*`) |
| Realtime | `supabase_realtime` publication has no tables |
| Extensions | `pgcrypto`, `uuid-ossp`, `pg_stat_statements` (in `extensions`), `supabase_vault`, `plpgsql` -- all installed by Supabase |
| Vault secrets | 0 |
| Cron jobs / database webhooks | none (no `cron`, `net` or `supabase_functions` schema) |
| Auth hooks | no hook functions in `public` |
| Edge functions | none (no `supabase/functions/`) |
| Custom roles | none (`cli_login_postgres` is the Supabase CLI's temporary login role) |
| Role timeouts | `anon` 3s, `authenticated` 8s, `authenticator` 8s statement / 8s lock. Supabase defaults: a fresh preview branch has identical values (2026-10-08) |
| Postgres version | production 17.6; a new preview branch gets 17.11. Upgrades are a dashboard action |
| JWT expiry | `app.settings.jwt_exp = 3600` (database-wide setting; the auth config is the source) |

## 3. Not in the database: set in the dashboard

None of these can be read from Postgres. Record each value here from the
dashboard (Authentication / Settings), then keep this file current.

### Auth

- **Site URL** -- `https://mysorrel.com` (set 2026-10-13). The confirm-signup
  template builds its link from `{{ .SiteURL }}`, so every confirmation
  email -- localhost signups included -- links to production.
- **Redirect URL allowlist** -- `https://mysorrel.com/**`,
  `http://localhost:3000/**` (set 2026-10-13). Must cover
  `<origin>/auth/confirm`: signup sends
  `emailRedirectTo: ${origin}/auth/confirm?next=/dashboard`
  (`lib/auth/signup.ts`), and password recovery sends
  `redirectTo: ${origin}/auth/confirm?next=/reset-password`
  (`lib/auth/actions.ts`). `origin` is the request's Origin header, so any
  other deployed origin (a preview) needs its own entry.
- **Confirm email** -- on (read 2026-10-13). An unconfirmed address can't
  sign in; login gets `email_not_confirmed` (`lib/auth/errors.ts`). The
  confirm-signup template's last line depends on this staying on.
- **Email templates** -- managed in the dashboard, pasted by hand from
  `supabase/templates/`. Supabase never reads that directory (no
  `config.toml`; `supabase config push` is never run). Edit the repo file,
  paste it into the dashboard, keep the two identical.
  - Confirm signup: custom, `supabase/templates/confirmation.html`
    (2026-10-13; re-pasted 2026-10-20, comment updated for the
    /confirm-email interstitial). Link is `token_hash` + `type=email` to
    `/auth/confirm`.
  - Every other template (reset password, magic link, email change,
    invite): TODO -- record whether each is default or custom.
- **SMTP** -- custom SMTP via Resend (`smtp.resend.com:465`, user
  `resend`), sender "Sorrel" <hello@mysorrel.com>. Read from production
  2026-10-12. DMARC exists (below); SPF and DKIM are awaiting Matt's
  confirmation that Resend shows them Verified -- launch blocker 5 until
  then. Sending and receiving for mysorrel.com: "Outside Supabase" below.
  sorrel-dev (tztbebdzlezlhvsbylsf): custom SMTP is OFF (read by Matt
  2026-12-07). Dev sends through Supabase's built-in mailer, whose
  hourly email cap is fixed: raising "emails per hour" doesn't lift it.
  Signup testing on dev stops at `429: email rate limit exceeded` after a
  few confirmation emails (docs/phase-7-findings.md, "sorrel-dev's email
  rate limit blocks signup verification").
- **Rate limits** (emails/hour, sign-ups, token refreshes, verifications)
  -- TODO. sorrel-dev's emails/hour was raised 2026-12-07 (value not
  recorded); it has no effect without custom SMTP.
- **Providers enabled** -- TODO (the app uses email + password only).
- **Password requirements, leaked-password protection** -- TODO.
- **Session settings** -- INTENDED, not yet confirmed (decided
  2026-10-17): inactivity timeout 30 min, time-box off; single session
  TODO. The server half of the idle sign-out: the backstop for when the
  client timer (`components/IdleTimeout.tsx`, 15 min) never runs. Replace
  "intended" with the value read from each dashboard and the date once set.
- **MFA, CAPTCHA** -- TODO.
- **JWT expiry** -- 3600s per section 2; INTENDED 1800s (30 min,
  2026-10-17), with the session settings above. Once changed, update
  section 2's `app.settings.jwt_exp` row to match what Postgres reports.

### API

- **Exposed schemas** -- TODO (expected: `public`, `graphql_public`).
- **Max rows** -- TODO.

### Database / project

- **Backups / PITR** -- daily snapshots on Pro. PITR is OFF for the beta,
  by decision (launch blocker 7, closed); revisit before charging.
- **SSL enforcement, network restrictions** -- TODO.
- **Connection pooler settings** -- TODO.
- **Branching** -- enabled; no GitHub integration (preview branches are
  created with `supabase branches create`, and do not apply migrations
  by themselves).

### Vault and scheduled jobs (migration 77)

- **Signup alerts** -- an email to the operator for new waitlist signups
  and beta applications. pg_cron job `signup-alerts`, every 5 minutes,
  runs `public.send_signup_alerts()`, which POSTs to Resend's API through
  pg_net. At most one email per type per 15 minutes, later rows
  summarised. Counts, type and a Supabase link only. State is in
  `public.signup_alerts` (`last_status` says why the last run did what it
  did).
- **Vault secrets, set by Matt in the dashboard, never in the repo:**
  - `signup_alerts_resend_key`: a Resend API key, sending access only,
    limited to mysorrel.com. Kept separate from the SMTP key.
  - `signup_alerts_to`: the operator's address. On dev it's
    `delivered@resend.dev` for a live test, or unset.
  - `signup_alerts_mode`: `log` writes `public.signup_alert_log` instead
    of sending (dev). Unset, or anything else, sends.
  - Missing key or recipient: nothing is sent and `last_status` says
    which. The rows go out once it's set.
- **pg_net's `net` schema grants USAGE to PUBLIC** (Supabase docs, read
  2026-11-20), so `anon` and `authenticated` hold SELECT on
  `net.http_request_queue` and `net._http_response`.
  - The queue row carries the Authorization header, the Resend key,
    until pg_net's worker sends it, usually within seconds of the
    commit.
  - `net` is not exposed through the Data API, and both roles are
    NOLOGIN, so neither can reach it. Recorded so the exposure is known
    if either of those changes.
  - Status: `pg_net` 0.20.4 and `pg_cron` 1.6.4 were available, not
    installed, on both projects (2026-11-20). Migration 77 installs them.

### Billing (migration 85)

- **The launch switch** -- `public.billing_launch.live_at`, one row per
  project, null = beta (everyone free, nothing reaches Stripe, no billing
  email). Matt sets it with SQL in the dashboard, per project:
  `update public.billing_launch set live_at = '<instant>' where id;`
  Accounts created before it get the 30-day launch window from it.
- **pg_cron jobs** -- `billing-daily` at 09:15 UTC runs
  `public.billing_daily()` (launch-window reminders, the 12-month
  lapsed-data emails and deletions); `billing-emails` every 5 minutes
  runs `public.send_billing_emails()` (Resend through pg_net, each row
  once, up to 5 tries, `Idempotency-Key` per row). Queue and log:
  `public.billing_emails` (`last_status` says what happened).
- **Vault secrets, set by Matt in the dashboard, never in the repo:**
  - `billing_emails_resend_key`: a Resend API key, sending access only,
    limited to mysorrel.com. May be the signup alerts' key or its own.
  - `billing_operator_to`: where operator alerts go (a dispute, a
    duplicate subscription). Unset: those rows wait.
  - `billing_emails_mode`: `log` records subject and body as sent
    without sending (dev). A `logged` retention warning never lets the
    12-month deletion through -- only one Resend accepted does. Unset,
    or anything else, sends.
- **The webhook's key** -- `SUPABASE_SECRET_KEY` (Vercel, server-only),
  used only by `app/api/stripe/webhook/route.ts`. service_role can
  execute the `billing_*` functions and holds no table privilege on any
  billing table (docs/rls-isolation-test.sql 2r).

### Outside Supabase

- **DNS for mysorrel.com** -- on Cloudflare (stated by Matt 2026-11-21).
- **Receiving: hello@mysorrel.com** -- Cloudflare Email Routing. The MX
  records are `route1.mx.cloudflare.net`, `route2.mx.cloudflare.net` and
  `route3.mx.cloudflare.net`. Mail to hello@ is forwarded to Matt's
  personal Gmail; the address itself is deliberately not written in the
  repo. The privacy policy names hello@ for deletion requests, so that's
  where they arrive.
- **Sending** -- Resend, both Supabase Auth's SMTP (above) and the signup
  alerts' HTTP API (migration 77), from hello@mysorrel.com.
- **DMARC** -- exists: `v=DMARC1; p=none; rua=mailto:<Matt's personal
  Gmail>` (stated by Matt 2026-11-21). `p=none` only monitors: mail
  failing SPF/DKIM is reported to that address, not rejected.
- **SPF and DKIM** -- not yet confirmed. Matt to check that Resend's
  Domains page shows both Verified for mysorrel.com; launch blocker 5
  (docs/phase-7-findings.md) is marked done only then.
- **API keys** in the hosting environment: `NEXT_PUBLIC_SUPABASE_URL`,
  `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SITE_URL` (see `.env.example`);
  since migration 85, server-only: `SUPABASE_SECRET_KEY`,
  `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`.
