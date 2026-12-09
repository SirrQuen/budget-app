# Phase 7 findings

## Launch blockers (authoritative list, 2026-10-07)

**This list is the single source for what blocks launch.** It merges this
file with Section 15 of Phase-7-Verify.md. Most blockers here were found by
the audit and were never written as TODOs, so a TODO scan of the code does
not answer "what blocks launch"; read this list. Keep it current: an item
leaves this list only when it is verified done, with the date and how.

1. ~~Composite foreign keys.~~ **Closed 2026-10-08.** Migration 44 in
   production: every reference between user-owned tables is a composite
   FK, so no role can write a cross-user reference. Verified: RLS harness
   233/233 against production (section 8 rejects each one as the table
   owner), audit 0 on all 13. See "Cross-user foreign keys" below.
2. ~~Schema drift from Section 1.~~ **Closed 2026-10-08.** The chain had
   never rebuilt from zero; migrations are squashed to a baseline dumped
   from production. Verified: a fresh preview branch built from the
   baseline file alone diffs clean against production, and production's
   history is reconciled to it. See "The migrations have never rebuilt
   the database" below. (Numbering kept so references to blockers 3-8
   stay valid.)
3. **WCAG AA contrast and reflow failures:**
   - the dark-theme `--critical` token
   - `--ink-muted` on raised surfaces
   - the 3:1 UI-boundary failures on every form field and focus ring
   - 320px reflow overflows on transactions, settings and categories

   *Repo state:* `d04eda2` (2026-10-07) changes `--critical`, `--ink-muted`,
   adds `--field-border`, and makes the field focus ring solid, with
   measured ratios in its message; re-measured 2026-10-10, all hold
   (dark `--critical` is 4.53 on the delete-panel tint, the tightest).
   320px reflow fixed 2026-10-10: transactions filter selects, settings
   theme toggle, and list names on categories, accounts, recurring and
   the dashboard (wrap below sm, truncate from sm up), plus dashboard stat
   tiles (one column below 360px). Measured in the running app at 320 and
   375px: no route overflows and no text truncates.
4. ~~No marketing page.~~ **Closed.** A static landing page replaced the
   `/` redirect on 2026-10-13 (`8416d2a`): it says what Sorrel is and
   links the legal pages. The waitlist was added 2026-10-22 (migration
   51). The original finding -- `app/page.tsx` only redirected, so a
   stranger saw a login form with no explanation -- no longer applies.
5. **Custom SMTP with a verified sending domain** on mysorrel.com,
   including SPF, DKIM and DMARC. The default Supabase mailer is
   rate-limited and its mail lands in spam.
6. ~~Privacy policy and terms of service.~~ **Closed 2026-10-20.** Live at
   /privacy and /terms, linked from Settings, the landing page footer and
   the signup form. See "Privacy policy and terms (A2)" below for the
   dates and the standing obligation they carry.
7. ~~The PITR decision.~~ **Closed by decision.** PITR is OFF for the
   beta. Daily backups (Pro), so up to 24 hours of data can be lost;
   that's disclosed in the privacy policy ("Backups") and the terms
   ("Sorrel is in beta"). Revisit before charging.
8. **The Section 10 error-handling fix pass**, in full. Its design decisions
   are already made; see "Error handling audit" below.

   *Repo state:* every item in the pass is committed on
   `chore/schema-drift` (2026-10-09, `81a5ae9` through `6d84f27`), with
   unit tests for the classifier, the proxy's 503, the error page's three
   cases and the auth copy; `npm test` 136/136. Not yet verified in a
   running production build: in particular that a Server Component's
   `UnreachableError` digest reaches `app/error.tsx` intact (taken from
   Next's `create-error-handler.js`, not observed). Close this item once
   that's checked with the auth server blocked.
9. **Billing go-live (before `billing_launch.live_at` is set on
   production):** `/beta/terms` published, since the founding consent
   links to it and it doesn't exist; the portal's "Pause plan" turned off
   in the live portal settings. See "Build B: the founding consent links
   a page that doesn't exist" and "The Stripe portal can pause, release a
   schedule and lock someone out" below. Added 2026-12-07.

### Phase 8 Stage A, mapped to this list

`docs/Phase-8-Beta-and-Launch.md` is the original plan (written
2026-10-13) and names its items A1-A9. Status lives here, not there. For
items with a blocker number, the blocker above is the status; the three
without one are tracked in this table.

| Stage A | Item | Blocker | Status |
|---|---|---|---|
| A1 | Custom SMTP with a verified domain | 5 | see blocker 5 |
| A2 | Privacy policy and terms of service | 6 | see blocker 6 |
| A3 | Composite foreign keys | 1 | see blocker 1 |
| A4 | Error visibility you can actually read | 8 | see blocker 8 |
| A5 | A landing page that explains what this is | 4 | see blocker 4 |
| A6 | Decide how people get in | -- | **Closed 2026-10-22.** Invite code at signup, `lib/auth/inviteCode.ts`, shipped 2026-10-13 (`65e823f`). |
| A7 | Decide the PITR question | 7 | see blocker 7 |
| A8 | Check it on devices you don't own | -- | **Open.** |
| A9 | A feedback channel that isn't texts | -- | **Open.** |

Blockers 2 and 3 have no Stage A equivalent; they came out of Phase 7.

Not blockers: the streak redefinition (see "Streak: redefined as days
opened" below) is decided and scheduled after Batch 1.2 and these
blockers. The strip is hidden until then.

## Cross-user foreign keys could make an account undeletable (2026-10-04)

**Status: closed 2026-10-08 -- composite FKs (migration 44) in
production.** Was a launch blocker; mitigated in RLS by migration 37
first.

Section 4 of `docs/rls-isolation-test.sql` going green does NOT close this
entry. It proves the RLS mitigation only; see "Mitigation" below for what
it does not cover.

### Consequence (this is what sets the severity)

A user who cannot delete their account is a legal problem for an app
holding financial records -- erasure requests have to succeed. Today, one
row the user does not own and cannot see can make `delete_own_account()`
fail permanently for them, and nothing in the app can clear it.

The *attack* is hard (it needs another user's UUID, which is random and
never shown across accounts). That is not the rating. The rating is the
consequence, and the consequence is reachable without any attacker: any
path that leaves a row pointing at another user's parent -- a bug, a
support-side data fix, a future import -- produces the same stuck account.

### Mechanism

Every FK from a user-owned table to a user-owned parent is single-column
and carries no ownership check:

| Child | FK | On delete |
|---|---|---|
| `transactions` | `accountid -> accounts(id)` | RESTRICT |
| `transactions` | `categoryid -> categories(id)` | RESTRICT |
| `transactions` | `goalid -> goals(id)` | SET NULL |
| `transactions` | `recurringid -> recurring_transactions(id)` | SET NULL |
| `recurring_transactions` | `accountid`, `to_accountid -> accounts(id)` | RESTRICT |
| `recurring_transactions` | `categoryid -> categories(id)` | RESTRICT |
| `investments` | `accountid -> accounts(id)` | RESTRICT |
| `budgets` | `categoryid -> categories(id)` | CASCADE |
| `goals` | `accountid -> accounts(id)` | SET NULL |
| `categories` | `groupid -> category_groups(id)` | RESTRICT |
| `goal_contributions` | `transactionid -> transactions(id)` | CASCADE |

FK checks run without RLS, and the INSERT/UPDATE policies only check the
row's own `userid`. So user B can insert a transaction with
`userid = B, accountid = <A's account>`. A never sees it (views are
`security_invoker`), so A's balances are fine -- but:

1. A calls `delete_own_account()`.
2. It deletes `transactions where userid = A` -- B's row survives.
3. `delete from public.accounts where userid = A` hits B's row through
   `transactions_accountid_fkey ON DELETE RESTRICT` and the whole function
   rolls back. A's account cannot be deleted.

Side effect of the same gap: `enforce_category_type()` is SECURITY DEFINER,
so its error message revealed whether a foreign `categoryid` is Income or
Expense. Fixed in migration 38 -- see "Mitigation".

`goal_contributions` checked its goal's owner but not its
`transactionid -> transactions(id)` (CASCADE) reference, which had the same
gap.

A second consequence, found by the harness: `recurring_tx_no_double_post`
is unique on (recurringid, occurrence date). B's row carrying A's
`recurringid` takes that slot, and A's own posting of the occurrence is
then rejected with 23505 -- another user could stop A's rent from posting.

**Confirmed reachable** (2026-10-04): `docs/rls-isolation-test.sql`
section 4 -- all 11 cross-user references accepted for an authenticated
user through the same path PostgREST uses.

**No existing cross-user rows** (2026-10-04):
`docs/cross-user-references-audit.sql` checked all 13 FKs between
user-owned tables -- 0 mismatched rows each. The audit was itself proven
by planting one mismatch in a rolled-back transaction and seeing it
reported.

### Mitigation: migration 37 (shipped 2026-10-04)

`20261004000037_37_with_check_parent_ownership.sql` adds an ownership
`EXISTS` for every non-null reference to the WITH CHECK of each affected
INSERT and UPDATE policy. Verified:

- Harness: 205/205, section 4 all rejected with 42501 (was 11 accepted).
- Section 6 (new): 20 same-user writes in every shape the app uses --
  nullable references null and set, transfer legs, edits on an archived
  account -- all accepted.
- App end to end, in the UI against production on the test account:
  create account, create transaction, edit it (amount, description,
  category), create a recurring schedule, create a budget. All succeeded;
  test rows removed afterwards.

What it does NOT cover -- why composite FKs were still required (now migration 44):

- **It lives only in RLS.** `service_role`, the table owner, and any
  SECURITY DEFINER function write straight past it. Today nothing does,
  but only because of CLAUDE.md rules ("never use the service role key in
  application code"). Those are rules, not guarantees -- a billing sync, a
  support-side fix, an import, or a future DEFINER function reopens the
  hole silently. A composite FK is enforced for every role in every
  context.
- **Category-type oracle -- fixed separately in migration 38
  (2026-10-04).** `enforce_category_type()` and
  `enforce_recurring_variability_scope()` are SECURITY DEFINER BEFORE
  triggers, which run before RLS checks the new row, and they looked up
  categories by id alone. A foreign `categoryid` got a different response
  from a made-up one (4 cases confirmed: one via transactions, three via
  recurring `requires_confirmation`/`date_tolerance_days`/
  `amount_is_variable`), revealing that the id exists and its type. Both
  lookups are now scoped to `userid = new.userid`; harness section 7
  asserts each pair gets an identical response, and that the triggers
  still reject mismatches on the user's own categories.
  Trade-off that adds to the case for composite FKs: a write that
  bypasses RLS with a cross-user `categoryid` now skips the type check
  rather than applying it against the other user's category.

### Structural fix: migration 44 (in production 2026-10-08)

`20261008000044_44_composite_foreign_keys.sql`. Decisions taken while
building: all 13 references are composite (not only the RESTRICT ones);
constraint names are unchanged (`lib/db/recurring.ts` embeds by name);
`goal_contributions` gained a `userid` column, backfilled from its goal,
NOT NULL, set by `contributeToGoal()` from the session, and required to
equal `auth.uid()` by its INSERT/UPDATE WITH CHECK. Every other policy is
unchanged -- RLS still answers first (42501), the FK is the guarantee.

Verified 2026-10-08:

- Production, read-only: `docs/cross-user-references-audit.sql` 0 on all
  13 references; Postgres 17.6 (the `set null (col)` form needs 15+).
- Preview branch `composite-fk-verify` (built from the baseline):
  - Planted one cross-user transaction, pushed: the pre-flight aborted
    with `transactions.accountid: 1`; the transaction rolled back whole
    (no `userid` column, history unchanged). Removed the row, pushed:
    applied.
  - All 13 FKs composite with original names and ON DELETE actions; 6
    `unique (userid, id)` keys; contribution `userid` backfilled.
  - RLS harness 233/233, including new section 8: 15 cross-user writes
    as the table owner (RLS bypassed) each rejected 23503 by the named
    FK; the 3 SET NULL FKs null the reference and keep `userid`.
    Section 4 still rejects with 42501 (RLS before FK).
  - `delete_own_account()` on a user with contributions: 0 rows left.
  - PostgREST, signed in as a branch user: the exact embed strings from
    `lib/db` (recurring, transactions, categories, contributions) all 200
    with the right parents.
  - `lib/database.types.ts` generated from the branch; tsc, lint, tests
    clean. Branch deleted.

- Production, 2026-10-08: audit 0 on all 13 immediately before;
  `db push` applied 44 alone (history now `00000000000000`,
  `20261008000044`). After: 13 composite FKs, no null contribution
  `userid`, RLS harness 233/233 with 0 rows left behind, audit 0 on all
  13. `gen types --linked` byte-identical to the branch-generated file.

Original plan, kept for the reasoning:

Composite FKs so a child can only reference its own user's parent:
`unique (userid, id)` on each parent, then each FK rewritten as
`(userid, accountid) references accounts(userid, id)` and so on, keeping
each FK's existing ON DELETE action. `SET NULL` FKs need the column-list form
(`on delete set null (goalid)`) so the cascade doesn't null `userid` too.
Check for existing cross-user rows first -- `ADD CONSTRAINT` fails on them,
and any found are exactly the stuck-deletion case. Run
`docs/cross-user-references-audit.sql` immediately before applying (0 on
2026-10-04; migration 37 should keep it at 0 for PostgREST writes).
`goal_contributions` has no `userid`, so its `transactionid` FK needs a
different shape (a `userid` column, or a trigger) -- decide when building.

This is a significant migration on live tables: unique constraints plus
rewritten FKs. **Validate it on a Supabase preview branch before it goes
near production.**

### Interaction with Section 5 (account deletion)

`delete_own_account()` deletes only the caller's rows and then hits
ON DELETE RESTRICT. Section 5 must test deletion **with a foreign row
present** (another user's transaction pointing at the deleting user's
account), not only the clean path. Before the fix that test should fail;
after it, the foreign row cannot exist to begin with. Since migration 37
the foreign row can't be created through PostgREST, so the test has to
plant it as the table owner -- which is exactly the RLS-bypassing path the
composite FKs exist for.

## The migrations have never rebuilt the database (2026-10-08)

**Status: closed 2026-10-08.** Record: `docs/schema-drift-current.txt`.
Verified by, in order:

1. Fresh preview branch `drift-verify-3`, baseline pushed: schema dump
   (`--schema-only --no-owner -n public`, ACLs kept) diffs clean against
   production -- only the Postgres version in the dump header differs
   (17.11 vs 17.6). Auth trigger, `authenticator` setting and
   `bank_holidays` rows match; RLS harness 215/215.
2. Production history reconciled by hand with
   `docs/squash-history-reconcile.sql` (rehearsed on the branch first).
   History is now one row, `00000000000000 | baseline`, 350 statements,
   md5 `fd2ef61c...`; `supabase db push --dry-run`: "Remote database is
   up to date."
3. Production schema re-dumped after the reconcile: byte-identical to
   the pre-reconcile dump apart from pg_dump's random `\restrict` token.
4. Fresh preview branch `batch-1-1-final` from commit `639e62b`
   (migrations folder = the baseline alone). The platform built it by
   replaying production's recorded history (status FUNCTIONS_DEPLOYED);
   then `supabase db reset --db-url <branch>` rebuilt it from the file on
   disk -- applied with no errors, and the history row it wrote matches
   production's exactly (350 statements, same md5). Schema dump diffs
   clean against the post-reconcile production dump (version header
   only); auth trigger, `authenticator` setting and `bank_holidays` rows
   match; RLS harness 215/215.
5. **2026-11-09: the full chain built from empty -- the first time since
   the squash.** Items 1 and 4 built the baseline alone; nothing had
   applied the migrations written after it to an empty database until
   throwaway project `sorrel-scratch-chain` (`pxscrlbiqjmarmedzfhl`,
   created that day, deleted the same day). Range: all 17 files in
   filename order, `00000000000000_baseline` through `20261104000057`
   -- baseline, 44, 45, 46, 47, 48, 49, 50, 51, 53, 54, 56, 58, 59, 60,
   61, then 57 (its re-derived timestamp sorts it after 61). Its
   `schema_migrations` held all 17 in that order, and 57's objects were
   present as written: `v_goal_monthly_holds` with `remaining_to_target`
   (the e93eb68 cap), depending on `v_upcoming_recurring` and
   `v_goal_progress` as 58-61 leave them; `goals.funding_recurringid`;
   `set_goal_funding(uuid, uuid)`. This answered the hold rule's
   renumbering question for 57 -- the number stands -- and is the only
   evidence the post-squash chain rebuilds. Not covered: anything after
   57 (62-64 were unmerged), and no RLS harness or schema diff was run
   on it. A local rebuild wasn't possible that day: Docker Desktop needs
   WSL, which isn't installed, and the local PostgreSQL 17/18 installs
   are client tools only.

Side effect, explained: preview branches without a GitHub integration
are built by replaying production's recorded history. Until the
reconcile that was the 42 old migrations, which fail at 01 -- hence
`MIGRATIONS_FAILED` on every earlier branch and on the default `main`
branch record since 2026-10-04. A fresh branch now builds correctly.

**Flagged, not changed -- `service_role` has no table access in
production.** It holds only REFERENCES, TRIGGER, TRUNCATE, MAINTAIN on
all 14 tables and 14 views: no SELECT, INSERT, UPDATE or DELETE. No
archived migration revokes it; 05 says an unrecorded "hardening pass"
revoked DML and 05 restored it for `authenticated` only, while its own
comment expects `service_role` to write billing state. The baseline
reproduces production exactly, so this carries over. Anything using
the secret key (a billing sync) gets 42501. Decide whether that is
intended before building one.

Migration 01 depends on a pre-existing EverNest schema that no migration
creates, so this chain has NEVER been able to rebuild from zero. 01-04
were written to modify a schema built by hand in the dashboard: 01's
second statement is `select count(*) from families`, and `accounts`,
`transactions` and every other base table are only ever altered, never
created. That base schema is not recorded anywhere -- not in this repo,
not in `~/evernest`, not in `sorrel-backups` (the oldest dump, 2026-09-28,
postdates 01).

Found 2026-10-08: `supabase db push` of 01-43 to an empty preview branch
(`drift-rebuild-1`) failed at 01, statement 2, `relation "families" does
not exist` (42P01). The default branch has shown `MIGRATIONS_FAILED`
since 2026-10-04, which is consistent with this.

Consequences:

- No preview branch, `db reset` or new project has ever had this schema.
  Every "verified" claim in this file was verified against production
  only.
- The Section 1 drift question ("what exists only in production?") had
  no answer: the answer was "everything 01-04 assume".

Fix (decided 2026-10-08): squash. A schema dump of production becomes
`supabase/migrations/00000000000000_baseline.sql`; 01-43 move to
`supabase/migrations/_archive/` (the CLI ignores subdirectories --
checked 2026-10-08 with a probe file, absent from `migration list`). Git
keeps the history; the folder exists for reproducibility. A baseline
dumped from the database it is registered against cannot be wrong about
it, where reconstructing the pre-01 schema could only be guessed.

The baseline dump keeps ACLs (`--schema-only --no-owner -n public`), and
so does every verification dump: `--no-acl` would drop ~70 GRANT/REVOKE
statements and make that whole class of error invisible to the check.

Outside a `-n public` dump, carried into the baseline explicitly, each
read from production 2026-10-08:

- `on_auth_user_created` on `auth.users` -- the only non-internal trigger
  on that table.
- `alter role authenticator set pgrst.db_pre_request =
  'public.apply_user_timezone'` (from 40).
- `bank_holidays` rows (~110; 25, trimmed by 41) -- reference data
  `lib/businessDays.ts` reads. A schema-only baseline would leave it
  empty and no schema diff would notice.

Data statements that do NOT carry over, deliberately: one-time
corrections of rows that existed when they ran -- 03 (backfill of
pre-trigger users), 04 (`category_type`), 06 (liability sign), 11
(category replacement), 22 (`opening_date`), 24 (`next_due_date`), 29
(`requires_confirmation`), 30 (`date_tolerance_days`), 41 (`next_due_date`
recompute). A fresh database has no such rows. `bank_holidays` is the
only table without a `userid` and the only data a fresh database needs.

What a dump cannot capture at all is listed in `docs/supabase-config.md`.

### Archived files vs what production ran (2026-10-08)

Checked once, before the reconcile deletes the evidence: each file in
`_archive/` against its `supabase_migrations.schema_migrations.statements`
entry, the SQL that actually ran. Whitespace ignored; each statement's
`;` restored, since the CLI stores statements without it.

- 28 identical. 13 identical except comment lines after the last
  statement, which the CLI does not store (01, 02, 03, 04, 14, 15, 16,
  17, 22, 34, 39, 40, 41) -- a storage artefact, not an edit.
- **1 mismatch: 07 (`07_transfers`) was edited after it ran.**
  Production ran a bare `alter table transactions alter column
  categoryid drop not null;`. The file has that statement wrapped in a
  `do $do$` block guarded by an `information_schema.columns` check
  (`is_nullable = 'NO'`), plus a comment saying the guard matches the
  file's idempotent style. Nothing else in the file differs. The edit
  predates the file's only commit (`c3b3c1c`, 2026-08-25), so the repo
  never recorded what ran.

  Effect: none on production. Both forms leave `categoryid` nullable,
  the guard only makes a re-run a no-op, and the baseline diff confirms
  the end state. But it is the repo-doesn't-match-reality problem in a
  form the schema diff cannot see: edit a migration after applying it
  and nothing records that the file is not what ran. Applied migrations
  are never edited; a change is a new migration.

The full history table, statements included, is saved at
`sorrel-backups/2026-10-08/migration-history-before.txt`. Re-checked
against that file after the reconcile (2026-10-08): its 42 rows are
statement-for-statement identical to the live rows compared above, and
the comparison gives the same result -- 41 match, 07 differs.

Migration 10 never existed in git (this repo or `~/evernest`) and never
ran: production's history goes from `20260828000009` to
`20260828000011`.

## Section 1: `profiles -> auth.users` FK exists only in production (2026-10-06)

**Status: fixed in migration 39 (2026-10-06).**
`20261006000039_39_profiles_auth_users_fk.sql` recreates the FK with the
identical definition, renamed to `profiles_id_fkey`. Verified in production
afterwards: exactly one FK, `ON UPDATE CASCADE ON DELETE CASCADE`. The
diff of production against a fresh rebuild for other dashboard-only
objects: **closed 2026-10-08** -- no migration chain could rebuild at
all; the baseline replaces it and diffs clean against production,
`profiles_id_fkey` included. See "The migrations have never rebuilt the
database".

Production has:

```
profiles_userid_fkey  FOREIGN KEY (id) REFERENCES auth.users(id)
                      ON UPDATE CASCADE ON DELETE CASCADE
```

No migration in `supabase/migrations/` creates it. It predates migration 01
(created by hand in the dashboard), and migrations 14/16 only *assert* it in
comments. A rebuild from zero (`db reset`, a preview branch, a new project)
would produce a `profiles` table with no FK to `auth.users`.

Why it matters: `delete_own_account()` ends with
`delete from auth.users where id = v_uid` and relies on this cascade to remove
the `profiles` row. Without the FK, deletion "succeeds" and leaves an orphan
`profiles` row: the user's name, username, phone and `lastlogin`, which is
exactly the personal data erasure is supposed to remove.

Also note: the name is misleading. It's called `profiles_userid_fkey`, but
the column is `profiles.id`; there is no `userid` column on `profiles`.

Fix: an idempotent migration that drops and recreates the constraint with
the same definition, named `profiles_id_fkey` (done, migration 39). It's a
no-op on production and makes a rebuild reproduce it. Then diff the rest of production against
a fresh `db reset` for other dashboard-only objects. This one was found
only because deletion depends on it.

Verified CASCADE in production 2026-10-06 via `pg_constraint`
(`confdeltype = 'c'`).

## Section 5: account deletion end to end (2026-10-06)

Pre-checks, all against production:

1. `profiles -> auth.users` is `ON DELETE CASCADE` (see Section 1 above).
2. A user-facing flow exists: Settings -> "Delete account"
   (`app/(app)/settings/DeleteAccountSection.tsx`), with the typed `DELETE`
   confirmation re-checked server-side in `lib/actions/account.ts`, which
   calls `delete_own_account()` via `lib/db/profile.ts`, signs out locally,
   and redirects to `/account-deleted`. Not a blocker.
3. Cross-user RESTRICT blockers: run across **all** users, not only the
   test account. 0 rows on all 7 RESTRICT FKs.

Before-counts were taken for `+rls36` (`7971f982-…`): categories 57,
category_groups 11, settings 1, profiles 1, auth.users 1, auth.identities 1,
everything else 0. **The UI deletion was run on a different account**,
`+sorrel-sign-test` (`fa89fa73-…`), so there are no before-counts for the
account that was actually deleted. `+rls36` is unchanged.

Deletion of `+sorrel-sign-test` through the Settings UI:

- After-counts: all 21 rows 0. The audit log was already 0 (see the Phase
  8 item).
- Full sweep: `CLEAN` across 136 uuid columns in `public`, `auth` and
  `storage`, including views.
- App: logged out, shown the "all data removed" page with a sign-up link,
  no error.
- Re-signup with the same email: reported as working in the UI, but **no
  new `auth.users` row exists**. Unresolved, see below.
- `/dashboard` after deletion redirects to login, so the session is dead.
- Dev-server terminal: nothing logged during the delete.

Gaps in this run: without before-counts, nothing shows whether the deleted
account held transactions or accounts. It was a name-test signup from
2026-10-05, so probably only the trigger-created defaults. If so, it didn't
exercise the child-before-parent ordering through transactions -> accounts.
A seeded repeat was skipped by decision on 2026-10-06.

Open items carried forward:

- Re-signup with a deleted user's email: the UI reported success, but no
  `auth.users` row was created. Either the email used still belonged to an
  existing account (Supabase returns a normal-looking success for those, by
  design), or signup failed silently. Not yet determined which.
- Deletion of an account holding transactions, schedules, goals and budgets
  hasn't been verified end to end in production.

## Privacy policy and terms (A2)

Source: `docs/legal/privacy-and-terms.md` (rendered by `lib/legal.ts`).

- **Privacy policy:** published 2026-10-12. Revised 2026-10-20 to
  clarify the data-sharing wording ("Not now," dropped from the
  no-sharing sentence).
- **Privacy policy, revised 2026-10-21:** new section "If you join the
  waitlist" (migration 51, the landing-page waitlist): an email address,
  collected to send one message when Sorrel opens, used for nothing else,
  removed on request to hello@mysorrel.com. Revised before any account
  other than the operator's own test accounts existed. No notification
  obligation triggered. No new processor: the list lives in the same
  Supabase database.
- **Privacy policy, revised 2026-10-27:** the cookie paragraph now also
  names a first-party preference cookie, `sorrel_welcomed_on`, which
  remembers the date this browser last showed the opening animation (the
  daily welcome bloom). It holds a date and nothing else -- the user id
  was deliberately left out -- and expires after seven days. Two one-shot
  cookies set at sign-in (`sorrel_welcome`, `sorrel_signed_in`) live 60
  seconds and fall under the existing "support the sign-in process".
  **Not a material change; no tester notification sent.** Reasoning, so
  the judgment can be reviewed: the policy's notification obligation
  covers exactly three kinds of change -- a new processor, a bank
  connection, changed deletion behaviour -- and this is none of them. The
  cookie is first-party, never leaves the user's browser except back to
  mysorrel.com, carries no identifier, is not used for tracking or
  analytics, and doesn't change what data Sorrel holds about anyone. It
  also contradicts nothing a tester agreed to beyond the one sentence now
  updated. Spending the email channel on it would teach testers to skim
  the next policy email, which may be one that matters. (Wording note:
  the theme preference is not a cookie -- it's local storage, as the
  policy's next sentence already says -- so the cookie sentence doesn't
  claim it.)
- **Privacy policy, revised again 2026-10-27:** the cookie paragraph now
  also says a cookie may, "for up to a minute as you sign in, carry the
  name that animation greets you by". This revision added a **transient
  first-party cookie carrying a display name for up to 60 seconds**:
  `sorrel_welcome=daily:<greeting>` -- e.g. "Good evening, Matt." -- set
  by login() on the first sign-in of the day, read by the page as the
  sign-in response arrives so the opening animation can start before the
  app loads, and cleared the moment it's read (60-second max-age as a
  backstop). "Last updated" stays October 27, 2026: same day as the
  previous revision. **Not a material change; no tester notification
  sent.** Reasoning, so the judgment can be reviewed: it is none of the
  three triggers (a new processor, a bank connection, changed deletion
  behaviour). The name is the user's own preferred or first name, shown
  back to that same user on their own device; it is first-party, travels
  only between their browser and mysorrel.com, is not used for tracking
  or analytics, and changes nothing about what Sorrel holds -- the name
  is already in their profile. What made the user id wrong in
  `sorrel_welcomed_on` was 400-day persistence, not that it was personal;
  display text that exists for under a minute is a different thing.
- **Privacy policy, corrected 2026-11-17 (cookie and storage paragraph).**
  Raised 2026-11-17 by batch G's check: a "skipped payday" cookie would
  have made the paragraph untrue. Auditing it showed it was ALREADY
  untrue: "the only cookies Sorrel sets" was a closed list, and features
  since had added first-party cookies and browser-storage keys it never
  named. The audit, every key the app sets (2026-11-17):

  | Key | Where | Added by | Listed before? |
  |---|---|---|---|
  | `sb-<ref>-auth-token` (+ chunks, code verifier) | cookie | Supabase Auth | yes (signed in / sign-in process) |
  | `sorrel_signed_in` | cookie, 60 s | Sorrel mark fold, `53f5051` (2026-09-27) | yes (sign-in process) |
  | `sorrel_first_session` | cookie, httpOnly | preferred name, `e52871a` (2026-09-27) | yes (sign-in process) |
  | `sorrel_welcome` | cookie, 60 s | welcome bloom | yes |
  | `sorrel_welcomed_on` | cookie, 7 days | welcome bloom, `33a1232` (2026-10-27) | yes |
  | `sorrel_not_yet` | cookie | "Hasn't landed yet", `18a7616` (2026-10-17) | **no** |
  | `sorrel_coming_up_seen` | cookie | Coming up "Got it", `60daa96` (2026-11-09) | **no** |
  | `sorrel_whats_new_seen_<date>` | cookie | What's new "Got it", `cfa43f2` (2026-11-16) | **no** |
  | `sorrel_recap_seen_<YYYY-MM>` | cookie, 45 days | month recap, `9681b87` (2026-11-16) | **no** |
  | `sorrel-theme` | localStorage | theme | yes |
  | `sorrel_last_activity` | localStorage | idle sign-out, `51e2319` (2026-10-17) | **no** |
  | `celebrated-budget-<id>` | localStorage | budget celebration, `5f1e333` (2026-08-20) | **no** |
  | `goal-pct-<goalId>` | localStorage | goal stem, `04ba4f6` (2026-08-24) | **no** |
  | `sorrel.datedAhead` | localStorage | dated-ahead settle, `8df3631` (2026-11-10) | **no** |
  | `season-seen` | localStorage | seasonal leaf, `1fd77f3` (2026-11-16) | **no** |
  | `sorrel_signup_email` | sessionStorage, one-shot | check-your-email, `33191e8` (2026-10-20) | **no** |
  | `sorrel_runway_drawn` | sessionStorage | runway, `7fd0adb` (2026-11-17) | **no** |
  | `sorrel_payday_skipped` | cookie, 1 year; value is a hash of the user id | onboarding's skip, batch G (2026-11-17) | yes, written in ahead ("skipping a setup step") |
  | `sorrel_bills_card_dismissed` | cookie, 30 days; value is a hash of the user id | the bills card's Dismiss, batch G addition (2026-11-17) | yes ("dismissing a card") |

  The cookie sentence now adds "remember small choices you make in the
  app, such as dismissing a card, answering 'not yet' to a question, or
  skipping a setup step" (the last is batch G's skip cookie, written in
  ahead of it by ruling). The storage sentence now covers what's actually
  there: theme, display preferences, when you were last active (idle
  sign-out), what you last saw so animations only play on a change, and
  the one-shot signup email in the tab. "Last updated" November 17, 2026.
  **A correction, not a change in how information is handled; no tester
  email** (ruled 2026-11-17). Reasoning: it is none of the three triggers
  (processor, bank connection, deletion behaviour); every key is
  first-party, stays on the device or travels only to mysorrel.com,
  carries no tracking or analytics, and the data each holds was already
  being held -- the policy text simply hadn't caught up. The cause is
  process, so the rule now sits in CLAUDE.md's merge gate: a branch that
  adds a cookie or a localStorage key lists it in its report and updates this
  paragraph in the same branch.
- **Privacy policy, revised 2026-11-18 (beta tester application,
  migration 75, branch `beta-application`).** New section "If
  you apply to be a beta tester" for /beta (docs/Beta-Application.md):
  name, email and coded answers, collected to choose testers and email
  them about the beta, not shared, removed on request to
  hello@mysorrel.com. A bullet under "What is not deleted" says account
  deletion doesn't remove an application (as for the waitlist). "Last
  updated" November 18, 2026 -- the day the branch's migration went to
  sorrel-dev; bump it to the production deploy date if that's later.
  **Retention confirmed by Matt 2026-11-18:** not selected -- deleted 6
  months after applying or at public launch, whichever comes first;
  selected testers -- deleted when the beta ends. The TO CONFIRM line is
  removed. Deleting is the operator's job in the dashboard; nothing
  automates it yet. **Not a material change; no tester email.**
  Reasoning, so the judgment can be reviewed: it is none of the three
  triggers. No processor is added -- applications live in the same
  Supabase database, served by the same Vercel app, and no email is sent
  (so not Resend either). No bank connection. Deletion behaviour for
  users is unchanged: every account deletion still removes exactly what
  it removed before. What's new is a kind of data from people who are not
  users yet, held by a form they choose to fill in, under terms stated
  before they send it -- it changes nothing about how any existing
  user's information is handled, which is what the notice clause
  protects. The form adds no cookie, no localStorage or sessionStorage
  key, no third-party script and no dependency, so the cookie paragraph
  is unchanged. Not stored: IP address, user agent, referrer. (Vercel's
  own request logs are the platform's, as for every page; the policy's
  sentence is about what the application stores.)
  A failed submit is logged by SQLSTATE code only (the import rule,
  lib/db/imports.ts): a constraint error's detail repeats the submitted
  row, name and email included. lib/db/betaApplicationErrors.ts, pinned
  by its test. Found 2026-11-18 in review: the first draft used
  logDbError(), which logs the whole error. join_waitlist()'s path
  (lib/db/waitlist.ts) still uses logDbError(); its errors carry no
  address today (22023 and P0001 messages are fixed strings, and its
  insert can't violate a constraint the function hasn't already
  checked), so it was left as it is.
  Harness: rls-isolation-test.sql on sorrel-dev (tztbebdzlezlhvsbylsf)
  after migration 75, section 2m included, run by Matt 2026-11-18: 482
  rows, 0 false, ALL PASS.
  Merged 2026-11-18: `29155c2` (beta-application, fast-forward; the
  feature is `c915b0e`). Deployed 2026-11-18: migration 75 on production
  (sorrel-prod, ybdwqyihvbokowocvlgq; checked read-only, latest migration
  20261118000075, table and function present), main deployed, and
  mysorrel.com serves /beta, the landing button and the policy dated
  November 18, 2026. No tester note: no number a tester sees moved.
- **Privacy policy, corrected 2026-11-20 (import wording, migration 76,
  branch `import-categories-transfers`).** The import sentence said a CSV
  file "is read on your device and never uploaded: we receive only the
  transactions you confirm". The file is never uploaded, but its distinct
  DATES have gone to the server before Import since migration 68
  (`import_preview()`, to check them against balance dates). Now: "it is
  read on your device and the file itself is never uploaded. Its
  descriptions and amounts stay on your device until you confirm; before
  that, Sorrel only checks the file's dates against your balance dates."
  The import screen, Settings › Import and docs/Import-CSV.md were
  corrected to the same words. "Last updated" November 20, 2026 (bump it
  to the production deploy date if that's later). **A correction, like the
  cookie paragraph's; no tester email** (ruled 2026-11-20). Reasoning: it
  is none of the three triggers. No processor, no bank connection, and
  nothing new leaves the device: the dates were always sent, and what
  migration 76 adds before Import goes the other way (the user's own
  entries and category history, sent to their own browser).
  **Undo now restores rows as well as deleting them** (an entry a
  transfer joined goes back to how it was). Ruled 2026-11-20 that this
  isn't "changing deletion behaviour" in the policy's sense, so no
  email. Reasoning: that trigger protects how a person's data is removed
  when they delete it or leave. Undoing your own import is an edit you
  make to your own entries, and it removes nothing beyond what the import
  added. Account deletion is unchanged: `delete_own_account()` gains one
  line, deleting `import_pairings` before transactions, which removes no
  more data than it did before. No cookie or browser-storage key is added.
- **Terms of service:** published 2026-10-12, unchanged since.
- **Operator:** MW Cyber Architects LLC. **Contact:** hello@mysorrel.com.

**Standing obligation.** The policy promises testers an email before any
material change takes effect. Each of these triggers it:

- adding a processor (today: Supabase, Vercel, Resend)
- adding a bank connection
- changing deletion behaviour

Bump the policy's "Last updated" date with any revision. The obligation
starts when the first tester account exists. As of 2026-10-20 nobody has
signed up, so nothing is owed yet.

## Known limitation: forms require JavaScript (2026-10-27)

**Sign-in and every `useActionForm` form need JavaScript to submit.**
`useActionForm` wraps each server action in `guardAction` (a client
function) so a thrown action stays an inline error. React can only render
a form as a native, no-JS submission when its `action` is the server action
reference itself; a client wrapper isn't one, so the server-rendered form
carries React's placeholder, `action="javascript:throw new Error('React form
unexpectedly submitted.')"`. Found while verifying sign-in on 2026-10-27,
with scripts disabled in headless Chrome: Enter did nothing.

- **Practical effect:** a press of Enter (or the submit button) before the
  page hydrates does nothing -- no request, no error. With JS running, as
  the app already requires, every form works. Sign-in has always been
  this way; the 2026-10-27 welcome work didn't change it.
- **Not a lockout risk once JS runs:** if sign-in succeeds but the redirect
  never lands, the login form offers a plain "Continue to Sorrel" link.
- **Deferred until after the beta:** fixing it touches every form (pass
  the bare server action for progressive enhancement and keep the
  error-capture some other way). `useActionForm`'s comment, which used to
  say "a submit before hydration still posts natively", now says this.

## Goal money in safe to spend (2026-10-31)

**Status (2026-11-09): in production (pushed 2026-11-09, ahead of
62-64), merged to main as its own deploy. Tester note
`docs/tester-notes/2026-11-10-goal-money.md`, named for the day it
sends, not the planned 2026-11-04. It had been on sorrel-dev since the
browser check, which is why dev couldn't take 62-64 until it shipped.
Kept its number: the full chain built from empty in filename order on
2026-11-09 (see "The migrations have never rebuilt the database", item
5). The near-target finding below is fixed (e93eb68).**

**Status (2026-11-03): no longer held; re-derived on top of 58-61 to
ship as its own deploy, with its own tester note dated 2026-11-04.** The
hold existed because testers couldn't attribute a moving hero number to
a cause; a dated note per change answers that better than waiting.

Re-derived on `feat/goal-contributions-in-safe-to-spend` (main merged in):

- **New timestamp, same number:** `20261104000057_57_goal_monthly_holds.sql`.
  The old one (`20261031000057`) sorted before 58-61.
- **The view checked against today's `v_upcoming_recurring`:** it reads
  `recurring_id`, `account_type` and `to_account_type`, unchanged through
  59 and 61. 59's occurrence count changes which transfers are counted --
  a limited transfer now ends after its last *occurrence*, not its
  second-to-last leg -- so `goal-monthly-holds-test.sql` gained section
  10 for it.
- **Grants made explicit**, as 61 does: 57 revoked only from public and
  anon, so on sorrel-dev the view would have taken INSERT/UPDATE/DELETE
  from that project's default privileges, the way 59's view did. Section
  11 checks the ACL; the RLS harness's 2d now checks
  `set_goal_funding()`'s grants.
- **New dependent:** `v_goal_monthly_holds` reads `v_upcoming_recurring`.
  The next migration that drops `v_upcoming_recurring` (as 61 did) drops
  and re-creates this view too.
- **Code:** `createRecurringAction` links a "Make recurring" source (60)
  before it links a goal (57), so a failed source link removes the
  schedule before any goal points at it.

**Found in the browser check on sorrel-dev (2026-11-03): a goal near its
target holds its full monthly amount.** Emergency fund, $950 of $1,000
saved, monthly target $200, nothing yet this month: it holds $200, though
it can only take $50 more. The view's rule is `max(0, monthly - contributed
this month)` and never looks at what's left to the target. It errs on the
cautious side, but it's money the goal will never need: safe to spend is
$150 lower than it should be. Likely rule:
`least(monthly - contributed this month, target - saved)`, floored at 0.
Not changed: it's a decision about the number, and 57 hasn't shipped.
**Fixed 2026-11-03 (e93eb68):** the hold is capped at the goal's
remaining amount (`v_goal_progress.remaining_amount`, exposed as
`remaining_to_target`), the rule above.

The original record follows.

**Original status (2026-10-31): built on `feat/goal-contributions-in-safe-to-spend`, unmerged.
Hold until the week of 9 November 2026. Reason: three changes to the
hero number inside a week leaves testers unable to give interpretable
feedback about it.** Migration 57 has been on a throwaway project only
(below), never sorrel-dev or production.

**Two held branches now carry migrations that touch goals:**
`feat/linked-goals` (52) and this one (57). Whichever merges second must
be RE-DERIVED on top of the first, not just given a fresh timestamp. 53
was written against a dev that had 52 applied and had to be re-derived;
the same trap is now set twice. Where they meet: 52 refuses
contributions to a linked goal, and 57 measures "contributed this month"
from contributions, so on top of 52 a linked goal would hold its full
monthly target every month. 52 also replaces `v_goal_progress` from its
pre-53 definition, and both add columns to `goals`. 52's timestamp
(2026-10-26) is already older than 53, 54, 56 and 57.

Safe to spend sets aside each goal's `max(0, monthly target - contributed
this month)`, per goal (one over-funded goal never covers another), flat
after the cushion and never pro-rated. It's derived in
`v_goal_monthly_holds`, never written. Archived, completed, no-target and
zero-target goals hold nothing. The breakdown names it beside the cushion
("Goals this month", then each goal). It comes off the headline only: the
running-low line stays the cushion alone. A cushion is money not to touch;
goal money can be deferred, and skipping a contribution when short is the
right call.

A goal can name the recurring transfer that funds it
(`goals.funding_recurringid`, composite FK, ON DELETE SET NULL of the link
only). While the projection counts that transfer (in
`v_upcoming_recurring` and `leaves_spendable_set`), the transfer is the
commitment and the target holds nothing, so the money never comes off
twice. A paused, ended or Checking -> Cash transfer isn't counted, so the
target holds again rather than the goal holding nothing. GoalForm asks
"Do you move this money automatically?" as soon as a monthly target is
typed, from the transfers the projection counts.

The link is asked from both ends, because the feature is only correct
when it exists. A goal set first and automated later is the same silent
failure with the steps reversed: nothing links it, and both the target
and the transfer come off safe to spend. So the recurring transfer form
asks "Is this for a goal?" at create, at edit, and from "Make recurring"
on a transfer row, whenever the transfer is one the projection counts.
Its answer goes through `set_goal_funding()` (migration 57), which links
one goal and unlinks any other in one call. When a transfer already
funds several goals (linked from the goal side), the form says so and
leaves them alone: one answer there would unlink the rest. The link is
written only when the form asked, so an edit elsewhere never drops it.

Named `funding_recurringid`, not `funding_schedule_id`: the FK convention
(no underscore before `id`, like `to_accountid`).

Before merging:

1. Push 57 to a **throwaway project**, never sorrel-dev while held.
2. There: `docs/goal-monthly-holds-test.sql` (new, 9 sections),
   `docs/rls-isolation-test.sql` (extended: the view in section 2, the FK
   in section 8 both ways), `docs/cross-user-references-audit.sql` (reads
   FKs from `pg_constraint`, so it already covers the new one),
   `npm run test:parity`.
3. Regenerate `lib/database.types.ts` from that project. The 57 entries
   were hand-written to match `gen types` and should come out identical
   apart from ordering (`v_goal_monthly_holds` sorts before
   `v_goal_progress`).

**Done 2026-10-31 on `sorrel-scratch-57` (`aqyccrjydauiriulljnu`)**, the
full chain pushed from zero (baseline through 57):

- **The chain builds from zero.** All 13 applied, remote history equal
  to local. Nothing had exercised that since sorrel-dev was rebuilt on
  2026-10-27.
- `goal-monthly-holds-test.sql` 19/19. `rls-isolation-test.sql` 279/279
  (273 before, plus the view's three checks, the FK both ways, and
  coverage). Cleanup 0 for both test users, the RLS waitlist rows, and
  every goal and schedule. `npm run test:parity` 99/99: it runs
  `db query --linked`, so it follows the CLI link, never `.env.local`.
  `cross-user-references-audit.sql` 0 on all 14 references, the new FK
  among them -- vacuous on an empty database: it shows the FK is
  audited, not that real rows are clean.
- **The hand-written types were wrong, not just reordered.** Every
  hand-written line is in the generated file, but `gen types` added two
  relationship entries the hand-written file lacked: `goal_contributions_goalid_fkey` and
  `transactions_goalid_fkey` each also reference `v_goal_monthly_holds`
  (`userid, goalid`), because the view exposes `goals(userid, id)` as
  `goalid`. Two orderings moved as well: the view, as predicted, and the
  two `goals_funding_recurringid_fkey` entries, which sort after the
  existing `goals` relationships, not before. `set_goal_funding` and the
  `goals` columns matched exactly. The generated file replaced the
  hand-written one. Against `main` it is 54 lines, all additions, all
  57's, so the chain from zero produces exactly `main`'s types for
  everything before it. Lesson: a view over a table with composite FKs
  gains relationship entries on every table that references that table.
  Generate types; don't hand-write them.

Known gaps:

- **Closed 2026-10-31: a transfer created after the goal wasn't
  linked.** The first build asked only on the goal side. The recurring
  side (above) closes it, before merge.
- **A new transfer whose goal link fails** is still saved, and the form
  says so ("Your transfer is saved, but linking it to the goal didn't
  work..."), since saving again would make a second schedule. The two
  writes aren't one transaction: the schedule's business-day dates are
  computed in TypeScript.
- **Linked goals** (`feat/linked-goals`, held) measure progress from an
  account balance, so "contributed this month" means something else for
  them. Decide when that branch lands.
- **`v_goals_summary` still filters on `status = 'Active'`**, which
  CLAUDE.md says isn't used for archive or completion. Nothing visible
  reads the affected fields (`planned_monthly_contribution`), and the new
  view doesn't use it. Separate fix.

### The held-migration rule was load-bearing here (2026-10-31)

CLAUDE.md's "a held branch's migration must never be pushed to the shared
dev database" caught 57 before it cost anything. Every earlier mention of
the rule was retrospective: linked-goals' 52 sat on sorrel-dev and
migration 53 was written around it, which is why dev was rebuilt on
2026-10-27. This is the first time it shaped what happened instead of
explaining what went wrong. 57 goes to a throwaway project
(`sorrel-scratch-57`), named so it can't be mistaken for sorrel-dev,
and is deleted the same day.

## Held branches that touch goals (2026-10-31)

Pointer only. The full records live on the branches, unmerged.

| Branch | Migration | Hold |
|---|---|---|
| `feat/goal-contributions-in-safe-to-spend` | 57: safe to spend sets aside this month's goal money | **Released 2026-11-03**, to ship as its own deploy with a dated tester note (2026-11-04), re-derived on top of 58-61. See "Goal money in safe to spend". |
| `feat/linked-goals` | 52: a goal's progress read from a linked account | Until that branch merges (its own commits say what it needs). |

**Whichever merges second must be RE-DERIVED on top of the first**, not
just given a fresh timestamp. 53 was written against a dev that had 52
applied and had to be re-derived; the same trap is now set twice. Where
they meet: 52 refuses contributions to a linked goal, and 57 measures
"contributed this month" from contributions, so on top of 52 a linked
goal would hold its full monthly target every month. 52 also replaces
`v_goal_progress` from its pre-53 definition, both add columns to
`goals`, and 52's timestamp (2026-10-26) is already older than 53, 54,
56 and 57.

57 was verified on a throwaway project (`sorrel-scratch-57`, deleted
2026-10-31), never sorrel-dev. Neither migration is on sorrel-dev or
production. Detail: that branch's `docs/phase-7-findings.md`, "Goal money
in safe to spend".

## Schedule amounts are unconstrained `numeric` (2026-11-03)

**`recurring_transactions.amount` and `next_amount` are plain `numeric`;
`transactions.amount` is `numeric(12,2)`.** So money can be written to a
schedule at any scale -- `1850`, `1850.00`, or `12.345` -- and nothing in
the schema stops a third decimal place. CLAUDE.md's rule is exact dollars;
for schedules it holds only because the forms send two decimals.

Found 2026-11-03 when `docs/expense-estimate-test.sql` (migration 58)
failed four checks on formatting: expected `190`, actual `190.00`, with
the value right. The test compared as text; it now compares as numeric
(`pg_temp.rec_num`).

**Where the mixed scale comes from.** `v_upcoming_recurring.amount` is a
`CASE` across sources of different types, so the column is plain `numeric`
and each value keeps the scale of the branch that produced it:

| Branch | Source | Renders |
|---|---|---|
| Fixed schedule | `r.amount` (unconstrained) | as written: `1850` |
| Variable, below three supplied | `r.amount` (fallback) | as written: `60` |
| Variable, mean of three | `round(avg(t.amount), 2)` | `150.67` |
| Card payment, statement entered | `r.next_amount` (unconstrained) | as written |
| Card payment, owed | `greatest(-balance, 0)` | balance's scale |
| `amount_high` / `amount_low` | `max`/`min` of `transactions.amount` | `190.00` |

**Production, read-only, 2026-11-03:** 69 schedules -- 35 store `amount`
at scale 0, 30 at scale 2, none beyond 2 decimals (`amount` or
`next_amount`). So nothing is wrong today; the constraint is missing.

**What it affects.** Not the app: PostgREST sends numeric as a JSON
number, so `1850` and `1850.00` parse alike, and the generated types say
`number` either way. It does affect anything that treats money as text --
`::text` comparisons (the test above), CSV export, string equality in SQL
-- and it lets a schedule hold an amount `transactions` can't: a 12.345
schedule would round on confirmation, so the ledger and the forecast
would disagree by a fraction of a cent.

**The fix (this branch, not yet written):** `alter column ... type
numeric(12,2)` on `recurring_transactions.amount` and `next_amount`, so
every money value in the view has scale 2 and the third decimal is
refused. Postgres won't retype a column a view reads, so the migration
drops and recreates `v_upcoming_recurring` around it -- re-deriving the
view from wherever it stands then:

- **after migration 58** (`fix/expense-estimate-high-end`), which appends
  `amount_high`. Write this on top of 58, never from a main without it.
- **with the occurrence-limit fix** (counting transfer occurrences, not
  legs), if that has landed -- it replaces the same view.
- **before or re-derived against held migration 57**
  (`feat/goal-contributions-in-safe-to-spend`), whose
  `v_goal_monthly_holds` reads `v_upcoming_recurring`: a drop cascades to
  it, so whichever lands second re-creates the other's dependants.

Check first that no row would change: with none beyond 2 decimals on
production, the cast is lossless there; re-run the count on the day.

**Written: migration 61 (2026-11-03).** Order: after 58, 59 and 60,
BEFORE 57, so 57's `v_goal_monthly_holds` is re-derived on top of it
rather than becoming a fourth dependent to drop.

- **Correction to the above:** `numeric(12,2)` doesn't refuse a third
  decimal place, it rounds it on write (12.345 is stored as 12.35), exactly
  as `transactions.amount` does. That still closes the gap: a schedule and
  the transaction confirmed from it round the same way, so they can't
  disagree.
- **Counted again on the day, read-only:** production has 70 schedule
  amounts and 6 statement amounts, none beyond 2 decimals, largest 5,000;
  dev has 10 and 0. The migration refuses to run if that has changed.
- **Dependents, read-only on both databases (identical):**
  `v_recurring_amounts` (reads `amount`, `next_amount`),
  `v_upcoming_recurring` (`next_amount`, and `v_recurring_amounts`),
  `v_integrity_issues` (`v_upcoming_recurring`). Nothing depends on
  `v_integrity_issues`. No function, policy or column grant reads either
  column. The view definitions hashed identically on dev and production,
  so each is recreated from its migration text unchanged. The one
  exception: `greatest(-balance, 0)` (a card's balance owed) is cast to
  `numeric(12,2)`, because a card owing nothing returned a bare `0`.
- **Dropped by name, dependents first, no CASCADE.** The ACL and all five
  comments are restored explicitly.
- **ACL drift found while enumerating:** on sorrel-dev,
  `v_recurring_amounts` granted INSERT/UPDATE/DELETE to `authenticated`
  and `service_role`, picked up from that project's default privileges
  (migration 59 granted only SELECT and never revoked the rest).
  Production has the baseline's ACL. 61 revokes everything and grants
  production's set on all three views, so dev and production now match.
- Checks: `docs/recurring-amount-scale-test.sql`.

## Commercial launch, not beta: an in-app "what changed" surface (2026-11-03)

Tester notes go out by message and are recorded in `docs/tester-notes/`
(sent date, migration, merge commit), starting with 57's. With five
testers and a direct channel, a message invites a reply, and replies are
the point of the beta. An in-app line is one-way, needs dismissal state
for one sentence, and puts a changelog on the hero, which should be
about the user's money rather than Sorrel's development. Decide this at
commercial launch, when there's no direct channel. Not before.

## Goal money columns are unconstrained `numeric` too (2026-11-03)

Found while re-deriving 57: `goals.target_amount`,
`goals.monthly_contribution` and `goal_contributions.amount` are bare
`numeric`, the same gap migration 61 closed for schedules. Production,
read-only, 2026-11-03: 4, 2 and 3 values, none beyond two decimals, so
nothing is wrong today. The fix is the same shape as 61 (retype, then
drop and re-create every dependent view by name -- `v_goal_progress`,
`v_goals_summary`, `v_goal_monthly_holds`, and whatever else the
enumeration finds). Not written. It would touch the views held 52
replaces, so it belongs after 52 is decided.

## Recurring dates: what each one means (2026-10-31)

A recurring schedule has one user-entered date, `next_run_date` (the form
calls it "Next due date"), and `next_due_date`, the same date after
business-day timing. For a transfer to a credit card it's the payment
due date. A variable card payment also stores `statement_day`, a day of
the month that `statementDateForCycle` walks back to from the due date
(the previous month when the statement day is later than the due day,
which is the usual card layout: statement on the 28th, due on the 22nd).
`date_tolerance_days` widens `next_due_date`. Outflows read only its early
edge; income reads both. Migration 56 records all four meanings as column
comments. Migration 50's header used to say tolerance was added to
transfers because "a statement doesn't land on a fixed day". It never
touched the statement date, and the header now says so.

Two gaps, both deferred:

- **The statement date has no tolerance.** For a variable card payment
  the "enter the amount" window (`isAwaitingStatementAmount`) opens on
  `statement_day` every month, wherever the statement actually posted.
  This is the unfixed half of the original card-payment report: the
  confirmation queue (migration 50) solved auto-posting; the static
  statement date was not addressed. **Deferred until a tester hits it.**
- **"Due" means two dates. Fixed 2026-10-31. Ruled 2026-10-31: the raw
  date (`next_run_date`) is an internal cursor and never reaches the
  user. The adjusted date (`next_due_date`) is what's displayed and what
  the forecast counts.**

  Built: the sheet's target is a `StatementCycle` (`lib/recurringSchedule.ts`)
  with named `cursorDate` (raw, walk-back only) and `dueDate` (adjusted,
  shown), so the two can't be swapped by position. All three callers fill
  both. `isAwaitingStatementAmount` takes the same cycle and closes on
  `dueDate`. A statement after an early-shifted due date leaves no window
  that cycle. RecurringRow's "enter the statement amount if you have it"
  switches on the adjusted date too. Form: the input is "Next date"
  (hint "Repeats on this day..."), the resolved line under it is
  "Due {date}" (matching the row's "Due {date}"), and the server errors
  and statement-day copy no longer call the raw date a due date.

  As ruled: the sheet's "due {date}"
  shows the adjusted date, and the statement-amount window closes on the
  adjusted date (the money has moved by then, so an amount entered
  afterwards is moot). The Nov 15 / Nov 17 split then disappears rather
  than needing reconciling. The form's "Next due date" / "Next: ..." pair
  is fixed in the same change: the date input is the cadence day the user
  sets, so it stops being called a due date, and the adjusted "Next:"
  line is the due date. The walk-back keeps reading the raw cursor
  internally. Detail of the split as found:

  The statement
  side is keyed on the raw `next_run_date`; the payment side on the
  business-day-resolved `next_due_date`. `statementDateForCycle` takes
  the raw cursor (`o.cursor`, `lib/safeToSpendProjection.ts:300`) while
  the payment is counted on `due` (`:442`). That part is probably
  harmless (the statement comes before the due date either way) but
  nobody chose it. The visible part is the word "due":
  - The confirm sheet says "due {target.dueDate}"
    (`ConfirmVariableAmountSheet.tsx:92`), and all three callers pass raw
    `next_run_date`. On the dashboard, the same object matches its row by
    `next_due_date` and hands the sheet `next_run_date`
    (`app/(app)/dashboard/page.tsx:174` vs `:180`).
  - The forecast counts the payment on the resolved date, and the
    Upcoming row beside the sheet shows the counted date (the early edge
    when there's a tolerance). One row can show three dates: "Nov 14" on
    the row, "due Nov 15" in the sheet, Nov 17 in the forecast.
  - The schedule form labels the raw date "Next due date" and shows the
    resolved one under it as "Next: ...".
  - The statement-amount window closes on the raw date
    (`dashboard/page.tsx:203`), so with "a few business days after" it
    closes before the payment is counted.

  Why it's not copy: the sheet uses one `dueDate` for two jobs, the
  walk-back (must stay raw, or the statement cycle moves) and the
  display. Fixing it means giving the sheet the resolved date as a second
  field from all three callers, and deciding which date closes the
  window. That second part is behaviour.

- **Short months walked back to the wrong statement. Fixed
  2026-10-31, before its February 2027 deadline.** `statementDateForCycle`
  compared the *clamped* statement day with the *clamped* due day, so a
  cross-month cycle collapsed onto the due date whenever a short month
  clamped the statement day down to the due day. Statement 31 / due 28:
  Dec 31 -> Jan 28, then Feb 28 -> Feb 28 (should be Jan 31). Statement
  30 / due 29 did the same in a short February. That month's "enter the
  amount" window was one day instead of about four weeks, and the
  projection priced the payment from the wrong cycle
  (`safeToSpendProjection.ts:300`).

  **The deadline was wrong: it wasn't February-only.** Statement 31 / due
  30 broke in every 30-day month, the first being November 2026. The
  condition was "statement day later than the due day, and the month too
  short for the statement day": any due day of 28 or later. No production
  schedule had it (the one with both days >= 28 is 29/30, same month,
  unaffected by the fix).

  The fix compares raw days. The function now takes the schedule's anchor
  (`start_date ?? next_run_date`, as `nextOccurrenceISO` uses), because a
  clamped cursor (Feb 28 for a 30th) has lost the due day. All four
  callers pass it: the projection, the dashboard prompt window, and the
  sheet from the dashboard and the recurring row.
  `lib/recurringSchedule.test.ts` pins the property for every pair across
  2026-2028: same month when statement <= due day, the month before when
  later, one statement per cycle.

The statement day is validated against the due date (2026-10-31,
`statementDayIsDueDay` in `lib/recurringSchedule.ts`). Only the due
date's own day is refused, compared as raw day numbers. Short gaps are
allowed, including 29 / 30, which only meets in February (both clamp to
the 28th, so that month's window is the due date alone). A statement day
after the due day is the normal cross-month cycle and is allowed. The
first version also refused any pair on the 28th or later. That was
broader than the agreed rule, matched a production row, and was narrowed
before shipping. The check is in `parseRecurringFields`, not a CHECK
constraint, because `advanceOneCycle` writes clamped cursors into
`next_run_date`, so a constraint would reject confirmations. It compares
against the date in the form. Editing a schedule whose cursor is clamped
(Feb 28 for a 30th) compares the 28th. Rows saved before the check stay
as they are until someone edits them.

### Statement day: the field's copy missed for one in seven (2026-10-31)

On production, 1 of 7 variable card schedules has a statement day one day
before its due day (29 and 30). Real cards give about three weeks between
statement and due date, so this is most likely an autopay or due date
typed into "Statement day". The field's hint didn't land for one in seven
uses, and it decides when Sorrel asks for the amount: that schedule's
window is currently one day (the 29th to the 30th; in February, the due
date alone).

Not a constraint problem: the save rule allows it, as agreed. The row is
left as it is. Matt is asking the tester what they meant.

The field was rewritten without waiting for that answer (2026-10-31): it
names the event ("What day does this card's statement close?") and is a
list of 1st to 31st, the last three marked "not every month". Separately,
the old form carried a typed value across the Amount / Statement day swap
(React reused the one number input): a $15 payment became statement day
15. Both fields now clear on every swap, pinned by
`app/(app)/recurring/RecurringForm.test.tsx`. Whether the tester's 29 was
that carry-over, an autopay date, or real is still their answer to give.

## The "I run every db push myself" rule was never enforced (2026-11-03)

**It held by convention, not by configuration, from the day it was
written.** CLAUDE.md has said since 2026-10-14 (`3a0c284`; the "never
allowlist it" wording since `0eaaf87`, 2026-10-16) that `supabase db push`
is run by Matt, every time, and never allowlisted, and it bans
`supabase db reset --linked` and `supabase config push` outright. Meanwhile
`.claude/settings.local.json` allowed two wildcards over the whole CLI:

- `Bash(npx supabase@latest *)` -- every subcommand of whatever version
  `@latest` resolved to that day.
- `Bash(npx supabase *)` -- the same family through the local binary.
  Pinning the CLI at 3.0.0 (`chore/pin-supabase-cli`) made this the exact
  form every Supabase command now takes, so it would have become the
  live hole the moment the first one was removed.

Between them they matched `db push --remote`, `db reset --remote`/
`--linked`, `config push`, `link` (relinking, which CLAUDE.md also
reserves to Matt), `projects delete`, `secrets set` and `functions deploy`
-- no permission prompt for any of them. A wildcard on a command family
silently grants everything in the family; the entry's intent (probably
the read-only `projects list` and `db query`) doesn't narrow what it
matches. CLI 3.0's own confirmation for hosted writes doesn't close it
either: it accepts `--yes`, and an allowlisted wildcard matches a command
carrying `--yes`.

Found 2026-11-03 while pinning the CLI. Whether either entry was ever
used to push, reset or change config wasn't checked and can't be told from
the repo. `settings.local.json` is gitignored, so when the entries were
added can't be recovered either.

**Fixed:** both entries removed 2026-11-03. Every Supabase command now
prompts.

**The same file, audited the same day** (what each entry matches, not
what it was for):

| Entry | Matches |
|---|---|
| `Bash(npx eslint *)` | Any eslint run, including `--fix` (rewrites source) and `-c <file>`/plugins (loads arbitrary JS). |
| `Bash(npx tsc *)` | Any compile, including emitting JS anywhere `--outDir`/`--outFile` points. |
| `Bash(git add *)` | Staging anything, including `git add -f` on ignored files -- `.env.local`. |
| `Bash(git commit -m ' *)` | Any commit whose message starts with `'`, plus anything after it: `--amend`, `--no-verify` (skips hooks, which CLAUDE.md forbids). With `git add *`, an ignored secret can be committed without a prompt. No push. |
| `Bash(npm run *)` | Every package.json script -- `test:parity` runs a remote query -- and any script added later. Package.json is editable, so this is arbitrary code behind one edit. |
| `Bash(powershell -Command "Get-Content -Encoding Byte -TotalCount 20 lib/database.types.ts")` | That exact read only. Harmless. |
| `Bash(python3 -c ' *)` | Arbitrary Python: a shell, `subprocess` included. On its own it matches every command every other rule here exists to gate, `db push` included. |

Remaining entries were left in place for Matt to decide; the last row is
the one that makes the others moot.

**Not yet done: enforcement.** Removing allow rules restores the prompt;
it doesn't make the ban configuration. Deny rules for the banned commands
in the committed `.claude/settings.json` would (a deny beats an allow and
isn't a per-machine file). Until then the rule is enforced by a prompt a
person has to read.

## "Make recurring" wrote the source transaction twice (2026-11-03)

**A tester hit it.** "Make recurring" created a schedule that knew nothing
about the row it was made from. People set the schedule's first date to
the source's own date (the form defaulted to today, and "this bill is on
the 6th" is the natural answer), so the queue asked for an occurrence
already in the ledger, and "It landed" wrote it again.
`recurring_tx_no_double_post` couldn't see the pair: the source had no
recurringid. The source's amount was also lost as estimate history.

**Fix (`fix/make-recurring-source-is-first`, migration 60).** The source
IS the first occurrence. Saving links it (`link_transaction_to_schedule()`,
both legs of a transfer, SECURITY DEFINER scoped to `auth.uid()`); the
first date defaults to the occurrence after it; the source anchors the
day of month. If linking fails, the new schedule is deleted rather than
left unlinked. The net: `confirmOccurrence()` refuses, before writing, a
date that already has a row linked to the schedule, and a one-tap confirm
when a linked row is in the occurrence's window; the queue item says so
first. Linked rows only. There is no same-amount detector.
DB checks: `docs/link-source-transaction-test.sql`.

**Production, read-only, 2026-11-03.** I looked for schedules whose
`start_date` equals the date of an unlinked transaction with the same
amount on the same account (the Expense leg, for a transfer). 12 pairs,
two users:

- **One user, 11 pairs, all created 2026-10-28**, each schedule 16 s to
  67 s after its source: 5 Expense, 3 Income, 3 Transfer. The sources are
  dated 2026-10-30 to 2026-11-23, mostly **in the future**: upcoming
  bills entered as transactions and then made recurring on the same date.
  None has been confirmed yet, so no duplicate rows exist. But one
  (2026-10-30, Expense) is already open in their queue, and the rest open
  as their dates arrive. They may already be double-counted in the
  forecast: balances have no upper date bound (only the anchor rule), so
  a future-dated row is in the balance today while its schedule is also a
  commitment.
- **One user, 1 pair: the reported duplicate.** A transfer created
  2026-11-01, confirmed once, and that confirmation sits on the same date
  as the unlinked source.

Not changed. Tester data is a conversation with them. The fix stops new
pairs; it doesn't link these 12 (they were made before it).

**Not caught, by design.** A person who logged a bill twice by hand and
makes the *earlier* row recurring gets a first date that may collide with
the later, unlinked row. Only a fuzzy match would see that, and that's
ruled out.

## Phase 8 policy item: auth audit log retained after deletion (2026-10-06)

**Decision: deliberate retention, not an oversight.** It must match the
privacy policy wording.

`delete_own_account()` does not touch `auth.audit_log_entries`. Any entries
for a deleted user keep their id (and, depending on the event, their email)
in `payload`. That's defensible: security logs have their own legal basis
(security, fraud prevention) and their own retention period, separate from
erasure of account data. The privacy policy has to say so explicitly, with
the retention period.

What the table actually holds in production (2026-10-06): **0 rows total**,
including none for the test account. Auth audit events most likely aren't
written to the database at all in this project (Supabase lets you turn that
off). They go to the platform's Auth logs, which the project cannot delete
from and which follow the plan's log retention. Confirm that setting in
Auth settings. The privacy policy wording has to cover the platform logs,
not the table.

Can it be deleted at all: the table is owned by `supabase_auth_admin`;
`postgres` has DELETE, `service_role` does not. So deleting is technically
possible from `delete_own_account()` (it runs as `postgres`). It's still
GoTrue-managed internal state, and Supabase's platform logs sit outside the
database regardless, so even deleting from the table wouldn't erase the
trail. That's a further reason to treat retention as the policy rather than
attempt erasure.

## Fixed: `seed_default_categories` callable by anyone (2026-10-04)

SECURITY DEFINER, trusted its `p_userid` argument, and still had Postgres's
default `EXECUTE` to `PUBLIC` -- so anyone with the public anon key could
write default categories into any user's account via
`/rest/v1/rpc/seed_default_categories`. Fixed out of band (anonymous write
to another user's data doesn't wait for a fix pass) in migration 36, which
also revokes the three trigger functions for tidiness. Verified: the RPC
now returns `42501 permission denied`.

`docs/rls-isolation-test.sql` section 2d asserts the function grants, and it
fails when an expectation is flipped. Re-run it after any migration.

Remaining PUBLIC/anon-executable functions, all SECURITY INVOKER and
harmless: `signed_amount` and `set_updated_at` (default PUBLIC);
`add_business_days`, `is_business_day` and `resolve_recurring_due_date`
(explicit PUBLIC; date arithmetic, none reads a user table -- only
`is_business_day` touches a table at all, `bank_holidays`, which anon can't
select); and
`username_is_available` (anon by design, for signup).

## "Leaves the set" classifier: only one of three consumers shares it (2026-10-06)

**Status: done. Fix 1 2026-10-08; fix 2 (cushion SQL) 2026-10-09.**

CLAUDE.md requires that Spendable Cash, the safe-to-spend projection and the
cushion suggestion all call one "leaves the set" classifier
(`lib/safeToSpend.ts`: `SPENDABLE_ACCOUNT_TYPES`, `isSpendableAccountType`,
`isSafeToSpendCommitment`). Audit result:

| Consumer | Uses the shared classifier? | Where |
|---|---|---|
| Projection | Yes | `lib/safeToSpendProjection.ts` imports both functions |
| Spendable Cash (starting balance) | ~~**No**: own copy of the set~~ Yes since 2026-10-08 | `getSafeToSpend()` in `lib/db/dashboard.ts`, `.in("account_type", [...SPENDABLE_ACCOUNT_TYPES])` |
| Cushion suggestion | **No**: whole rule rewritten in SQL | `suggested_safe_to_spend_cushion()`, migration 33 |

Also hand-copied at audit time: `getIncomeSchedules` in
`lib/db/dashboard.ts`. Now calls `isSpendableAccountType` (2026-10-08).

The classifier itself is correct. Verified against all eight required cases
(Checking<->Savings transfers not counted, either direction; Checking ->
Credit Card and Checking -> Investment counted; card purchases not counted;
Checking purchases counted; income into Checking counted as inflow; income
outside the set not counted). `lib/safeToSpend.test.ts` and
`lib/safeToSpendProjection.test.ts` pass (39/39). There is no direct unit
test for Transfer Checking -> Credit Card in `safeToSpend.test.ts`; add one.

### 1. Spendable Cash and getIncomeSchedules: mechanical

**Done 2026-10-08.** Both sites now use the shared set; `npm test` 112/112.
Not yet checked in the running app.

Pass `[...SPENDABLE_ACCOUNT_TYPES]` to `.in(...)` at `dashboard.ts:777`, and
call `isSpendableAccountType` at `dashboard.ts:670`. There's no design
question here.

**Spendable Cash comes first.** The projection takes its starting balance
from Spendable Cash and its obligations from the classifier. If those two
disagree about which accounts are in the set, the hero number is wrong.
`getIncomeSchedules` only picks the payday shown in the context line and the
settings page.

### 2. Cushion SQL: option (a), one SQL function

**Done 2026-10-09.** Migration 45
(`20261009000045_45_leaves_spendable_set.sql`) adds `leaves_spendable_set`
and rewrites `suggested_safe_to_spend_cushion()` to call it; its
`comment on function` replaces migration 33's unbacked claim with one that
names the function and the parity test. Parity test:
`docs/leaves-spendable-set-parity.sql`, run by `npm run test:parity`
(`scripts/leaves-spendable-set-parity.ts`). The open question below was
answered with "the `rls-isolation-test.sql` route": the runner computes the
TS answers from `ACCOUNT_TYPES`, pastes them into the SQL, and runs it
against the linked project in one transaction ending in ROLLBACK. Account
types are parsed from `accounts_account_type_check` (no enum conversion).

Verified 2026-10-09 against production with `--with` (the migration applied
inside the rolled-back transaction): 93/93 pass. Then each one-sided change
was checked to FAIL: a type added to the constraint only, a type added to
`ACCOUNT_TYPES` only, `leaves_spendable_set` counting Cash as spendable,
and a cushion that ignores the transfer destination. The same new type
added on both sides passes (122/122), with its cases generated
automatically. Afterwards: no leftover fixture user, no function, no
constraint change.

Pushed 2026-10-09; `database.types.ts` regenerated. After the push,
`npm run test:parity` (no `--with`) 93/93, `rls-isolation-test.sql`
233/233.

Create `leaves_spendable_set(from_type, to_type)` as the only SQL-side
implementation, and call it from `suggested_safe_to_spend_cushion()`.

**Not option (b), a stored flag.** The classification depends on account
TYPE, and account types are editable. If a user changed an account from
Savings to Investment, every stored flag on that account's history would be
wrong, and nothing would detect it. A derived value that depends on mutable
parent data doesn't get frozen at write time.

That leaves two implementations, one per language. A parity test is what
makes that safe:

- **Enumerate account-type pairs from the source of truth, not a hardcoded
  list.** Adding a seventh type must create new cases automatically, and the
  test must FAIL if only one side was updated. That property is the whole
  point.
  - Caveat found while recording this: **there is no Postgres enum.**
    `account_type` is `text` constrained by `accounts_account_type_check`
    (migration 04), and `lib/accountOptions.ts`'s `ACCOUNT_TYPES` mirrors it
    by hand ("Keep in sync if that constraint ever changes").
    `database.types.ts` types the column as `string`.
  - So the test must read the allowed values from the database, by parsing
    `pg_get_constraintdef` for `accounts_account_type_check` or by
    converting the column to a real enum or lookup table first. It must also
    assert that `ACCOUNT_TYPES` equals that set before it compares the
    classifiers. Otherwise a type added only to the constraint gets no cases
    on the TS side and the test passes silently.
  - Open: where the test runs. `npm test` is pure `node --test` with no
    database. The SQL half needs a connection, either the
    `docs/rls-isolation-test.sql` route or a DB-backed test runner. Decide
    in the fix pass.
- **Cover both halves of a transfer.** The two versions work out "leaves the
  set" differently:
  - SQL looks at the transaction's Expense leg and its sibling Income leg via
    `transfer_group_id`.
  - TS looks at the schedule's `account_type` / `to_account_type`.

  For every (from, to) pair, build a real transfer with both legs. Assert
  that the SQL counts exactly the Expense leg, never the Income leg, and only
  when the TS classifier says the transfer leaves the set. Also cover a plain
  Expense (no group) for each source type.

**Fix migration 33's comment** in the new migration's `comment on function`.
Its header says the cushion "uses the same 'leaves the set' rule as the
projection's obligations (`isSafeToSpendCommitment`)". Nothing guaranteed
that, which is how the duplicate got past review. Once
`leaves_spendable_set` and the parity test exist, the claim can point at
them. Until then, delete it. (A migration that has already run can't be
edited; the replacement comment carries the fix.)

### 3. `v_dashboard_kpis.cash_balance`: a fourth "cash", dropped (migration 46)

Correction: the 2026-10-06 audit called this `v_dashboard_summary`. The view
was `v_dashboard_kpis`. Its `cash_balance` was `Checking + Savings + Cash`.
Every other definition of cash is Checking + Savings.

**Dropped 2026-10-09** (migration 46), whole view, once each of these
checked out:

- Database: no view or function depends on it (`pg_depend`, `pg_proc`).
- App: `getDashboardKpis()` had no caller since `app/db-test` was deleted;
  removed. `pg_stat_statements` (reset 2026-07-20) showed 292
  `authenticated` reads of `cash_balance` alone. Those came from
  `getSafeToSpend`'s `.select("cash_balance")` (2d810c3), which was
  replaced in 3e712a9 on 2026-09-16 and has been on main since.
- Supabase dashboard: neither saved SQL snippet (`supabase snippets list`)
  references it.
- `docs/rls-isolation-test.sql`: case removed. Still 229/229 pass.
- `evernest/DATABASE.md` recommended `cash_balance` as the dashboard
  figure. Rewritten to say the view is gone and not to recreate it.

None of the other columns (`total_spent`, `total_earned`, `net_cashflow`,
...) had a reader either. Rebuild any that are needed from
`v_account_balances` / `v_net_worth` / `signed_amount()`.

### 4. `app/(app)/dev-projection/page.tsx`: deleted

This copy of the set was ignored by decision. It turned up on disk again
on 2026-10-06, untracked, after being recorded as deleted on 2026-10-04.
It was gitignored briefly, then deleted on 2026-10-06 and the ignore entry
removed. It was never committed.

## Spendable set: Checking + Cash (2026-10-29)

**Status: done. Migration 54 on sorrel-dev and production
(`ybdwqyihvbokowocvlgq`) 2026-10-29; merged to main (`1d3e135`) and
deployed straight after the production push.** Against production after
the push: `npm run test:parity` 99/99, `rls-isolation-test.sql` 273/273,
cleanup 0 (RLS and parity throwaway users, RLS waitlist rows).
`database.types.ts` regenerated from sorrel-dev with no change.

Rollback: `docs/rollback/20261029000055_55_revert_spendable_checking_cash.sql`
restores migration 47's set and the four comments 54 replaced. It lives
outside `supabase/migrations/` so a push never applies it by accident;
to use it, move it in and revert `1d3e135` in the same deploy. Checked
on sorrel-dev (54 applied, rolled back): pre-54 set and comments
restored exactly, and pre-merge TS + 55 passes parity 99/99.

The spendable set -- what Spendable Cash, the projection and the cushion
suggestion count -- changes from Checking + Savings to **Checking + Cash**.
Savings stays the user's money (net worth, the accounts list, the
per-type subtotals of migration 49, goals) but isn't spendable.

History:

- 3e712a9 (2026-09-16) removed Cash from the set. The commit records
  that it did, not why; no reason was written down anywhere. This notes
  the absence, not a reason.
- Re-added 2026-10-29 because, with Cash excluded, a Checking -> Cash
  transfer was counted as spending: withdrawing $100 at an ATM lowered
  safe to spend by $100 nobody had spent. The counter-argument -- a Cash
  balance goes stale, because nothing updates it automatically -- is
  acknowledged. It's answered by prompting people to update it, not by
  excluding the account type.

The change is the two lists and nothing else: `SPENDABLE_ACCOUNT_TYPES`
(`lib/safeToSpend.ts`) and `is_spendable_account_type()` (migration 54).
Consolidation held -- no third copy needed editing. Transfers reclassify
through the shared classifier, each taking the rules of the side it lands
on:

| Transfer | Treated as |
|---|---|
| Checking/Cash -> Savings | upcoming expense (early edge, counted overdue) |
| Savings -> Checking/Cash | upcoming income (late edge, drops out past it, stays in the queue) |
| Checking <-> Cash | ignored -- both in the set |

Also changed with it: the settings copy naming the set, the function
comments, and `docs/rls-isolation-test.sql` section 2c, whose oracle
restates the set independently on purpose.

Verified 2026-10-29 against sorrel-dev (`tztbebdzlezlhvsbylsf`), with the
migration applied inside rolled-back transactions: `npm test` 299/299;
`npm run test:parity` 99/99 with the migration, and 26 failures with the
TS change alone (the drift it exists to catch); `rls-isolation-test.sql`
273/273. The seeded user's hero goes from $14,364.61 to $6,064.61 -- the
$8,300 Savings balance, no more; net worth unchanged at $15,566.99.

**A paycheck that lands in Savings is no longer income** for safe to
spend. With no other income into Checking/Cash, the hero falls back to
window mode (next payday -> end of month). It used to say "no paycheck
scheduled" and offer "Add a paycheck", although the user has one. Fixed
2026-10-29: the hero now says "your paycheck lands outside checking and
cash" and offers "Point your paycheck at checking or cash to see further
ahead". It and settings read one classifier, `paycheckState()`
(`lib/db/dashboard.ts`: tracked / untracked / none). Window mode near
month-end can still leave out a bill due on the 1st -- that's the window,
not this change.

## Error handling audit (2026-10-07)

**Status: fix pass done in the repo 2026-10-09 (`81a5ae9`..`6d84f27`);
not yet verified in a production build -- see launch blocker 8.** The
"thrown action loses the form" item below was fixed separately, also
2026-10-09.

Audit of reads, error copy, schema leaks, swallowed errors and Server Action
failures. `/db-test` was fixed on the spot. Everything else is decided below
and goes into ONE fix pass, in the order listed. It's one piece of work
across the same files; don't split it.

### Fixed: `/db-test` was deployed and wrote the visitor's data

`app/db-test/page.tsx` had no environment gate. Any signed-in user who
opened `/db-test` in production ran ~45 write calls against their own real
data: it created and archived accounts and categories, created and deleted
transactions and budgets, and called `updateProfile` seven times. It also
rendered raw PostgREST `code`/`message`/`details`/`hint`. RLS kept it to the
visitor's own rows. **Deleted 2026-10-07**, not gated: nothing needs it. Its
two-user isolation check is what `docs/rls-isolation-test.sql` already does
at the SQL layer, and CLAUDE.md now points there. Side effect:
`getDashboardKpis()` lost its only caller. It and the view are now gone
(see section 3 above).

### P1: an unreachable auth server signs everyone out

**Done 2026-10-09.** `d2de8b5`: the proxy returns a self-contained 503
page, never a redirect and never a pass-through; `getUser()` throws an
`UnreachableError`, so `requireUser()` renders `app/error.tsx`.
`81a5ae9`: the 16 `getClaims()` sites go through `sessionUserId()`.
`lib/supabase/middleware.test.ts` fails on both wrong versions.

When Supabase Auth can't be reached, `getClaims()`/`getUser()` return an
`AuthRetryableFetchError` (status 0 on a network failure, 5xx/52x on an
outage). Three places read that as "not signed in":

- `lib/supabase/middleware.ts:61-67`: ignores the error. `claims` is null,
  so every protected request **redirects to `/login`**. A short Supabase
  outage signs out every user at once.
- `lib/auth/dal.ts:12`: `getUser()` error -> `null` -> `requireUser()`
  redirects to `/login`. Not logged.
- 15 `getClaims()` sites in `lib/db/*` (accounts, budgets, categories,
  goals, profile, recurring x4, settings x4, transactions x2): any
  `claimsError` becomes "Your session's expired". Not logged.

**Decision:** this is a third outcome, not "signed out" and not "signed in".
When middleware can't verify the session it must NOT let the request
through: "can't reach the auth server" is not "authenticated". It renders
an error state (503) saying the service is unreachable. It never redirects
to `/login`, and it never falls through to `NextResponse.next()`.
`requireUser()` and the 15 `getClaims()` sites make the same distinction:
`isAuthRetryableFetchError()` (public export of `@supabase/supabase-js`)
-> network-unreachable; a genuine auth failure -> auth-expired. The 15
sites go through one shared helper, not 15 copies of the check.

### P1 (equal): a failed read renders as a plausible zero

**Done 2026-10-09.** `3513fd1` (Recurring, Accounts) and `6d84f27`
(dashboard, categories, layout). Every `.data ??` left in `app/` carries
a comment saying why it's harmless. Beyond the lines below, the sweep
also caught: a failed variable-amount estimate on Recurring falling back
to the stored amount; the categories page reading a failed activity read
as "Not used yet"/$0; the dashboard's Upcoming list vanishing when the
projection failed; and the no-transactions dashboard dropping "Total
across accounts" on a failed net worth read.

A failed read must render an error state, never a believable empty list
or zero. This app's premise is a number you can trust.

- `app/(app)/recurring/page.tsx:57-74`: failed accounts / balances /
  categories reads default to `[]`. A failed balances read shows **$0** as
  a card payment's estimate (`:157`), which is silently wrong money. A
  failed accounts read hides "Add schedule"; a failed categories read
  leaves the pickers empty.
- `app/(app)/accounts/page.tsx:135-136`: a failed categories read leaves
  the pickers empty.

The fix pass sweeps every `result.data ?? []` / `?? 0` / `?? null` in
`app/` and decides each one: error state, or a documented harmless
degradation like `holidays` on the recurring page, whose comment explains
why it's only a preview.

### 1. The classifier: one function, six classes

**Done 2026-10-09** (`81a5ae9`). Shape-pinning test:
`lib/db/errors.test.ts`.

`describeReadError` and `describeWriteError` (`lib/db/errors.ts`) give the
same copy for a connect timeout, a missing GRANT (`42501`) and a genuine
bug. They are rebuilt on one `classifyDbError()` with these classes:

| Class | Detected by | User copy |
|---|---|---|
| network-unreachable | Supabase client's fetch-failure shape (below) | "We can't reach our servers right now. It's not you — try again in a minute." |
| auth-expired | `PGRST301`/`PGRST302`, JWT expired/invalid | existing "Your session's expired…" |
| permission-denied | `42501` | generic text; logged at error, because it's a GRANT bug |
| transient | `40001`, `40P01`, `55P03`, `57014`, `53300`, `08xxx` | existing "busy, try again" (reads get it too, not only writes) |
| not-found | `PGRST116` | per caller; often not an error at all (see `maybeSingle()` below) |
| unexpected | everything else | existing generic text |

**Shape-pinning test (required).** On a failed fetch `@supabase/postgrest-js`
(2.112.2) does not throw. It returns `{ code: "", message:
"<name>: <message>", details: "...Caused by: ... (<cause code>)", hint }`
with `status: 0` (`dist/index.cjs:394-434`). Detection relies on that
implementation detail. If an upgrade changes the shape, every network error
silently becomes "unexpected" and nothing fails. So a test drives a real
`PostgrestClient` with a `fetch` that rejects (a `TypeError("fetch failed")`
with an `UND_ERR_CONNECT_TIMEOUT` cause) and asserts that
`classifyDbError` returns network-unreachable. The upgrade then breaks a
test instead of the error handling. The auth side uses
`isAuthRetryableFetchError()`, which is public API and needs no pinning.

### 2. Copy: whose connection failed

**Done 2026-10-09** (`31c1866`). The server-unreachable case is
recognised in `app/error.tsx` by an `UNREACHABLE;` digest prefix, since
the message is redacted in production (`lib/unreachable.ts`). Test:
`app/error.test.tsx`.

Every database call runs on the Next server, so a server-side `fetch failed`
means the server can't reach Supabase. It does NOT mean the user is
offline. Three cases:

- Server can't reach Supabase: "We can't reach our servers right now.
  It's not you — try again in a minute."
- Browser offline (a Server Action or navigation failed in the browser):
  `app/error.tsx` checks `navigator.onLine` in an effect and shows "You
  appear to be offline." Today it says "Something on our end broke, not
  anything you did", which is wrong for someone who's offline.
- Everything else: the existing generic text.

"Check your connection" wording appears ONLY in the browser-offline case.

### 3. Auth error text leaks Supabase's raw message

**Done 2026-10-09** (`9f691f8`). An unreachable auth server gets the
UNREACHABLE copy. Test: `lib/auth/errors.test.ts`.

`lib/auth/errors.ts:32` falls back to `error.message` for any unmapped
auth code. That message reaches login, signup, forgot-password and reset.
GoTrue's real messages include "Database error saving new user" and
"Database error querying schema", and a network failure shows "fetch
failed". **Decision:** a fixed sentence to the user, the raw message to the
server log.

The rest of the app is clean on schema leaks: `lib/db` returns only fixed
strings, and `error.tsx` shows only the digest.

### 4. Smaller items

**Done 2026-10-09** (`9f691f8`), all five. `lib/date.ts` logs too, once
per zone, though the audit said its callers already guard it.

- `app/(app)/transactions/[id]/edit/page.tsx:37`: `notFound()` on *any*
  `getTransaction` error, so a timeout shows "page not found". It also uses
  `.single()`, so a legitimately missing row is logged at error level. Move
  to `.maybeSingle()`: `null` -> `notFound()`, error -> load-error state.
- `app/(app)/transactions/AddTransactionForm.tsx:181`: if
  `updateAccountOpeningDateAction` fails, the button does nothing, with no
  message and no change. Show the error. This is the one direct action call
  that doesn't check `result?.error`.
- `components/quick-add/QuickAddBar.tsx:115`: `suggestCategoryAction` runs
  in a `setTimeout` with no catch, so a network failure is an unhandled
  promise rejection. Catch it; a missing suggestion is fine.
- Deliberate swallows: keep the behaviour, stop discarding the error. Log
  `components/TodayProvider.tsx:67` (`syncTimeZoneAction(...).catch(() =>
  {})`) and `lib/format.ts:94,107,123,139` (a malformed date renders blank).
  `lib/date.ts:11` (invalid zone -> UTC) is already guarded by its callers.
  The localStorage guards, the cookie `setAll` in `lib/supabase/server.ts`
  and the inline theme script stay as they are.

### Re-audit (2026-10-09): three gaps the pass left

**Done 2026-10-09.**

- Settings saves (`lib/db/settings.ts`, the four updates) went through
  `describeReadError`, so a failed save read "We couldn't load your
  settings". `lib/actions/settings.ts` then replaced every message with
  fixed text, so an expired session or an outage read as "try again". Now
  `describeWriteError(error, "settings")`. The actions keep their own
  wording only when `mustReachUserUnchanged()` is false.
- `app/auth/confirm/route.ts` never logged a failed `verifyOtp` /
  `exchangeCodeForSession`, and an unreachable auth server on a signup link
  redirected to "Your email is confirmed". The decision is now
  `confirmFailure()` (`lib/auth/errors.ts`, tested). An outage answers the
  proxy's 503 page in place, so a reload retries the same link.
- The read copy for permission-denied / unexpected said "Refresh the page
  to try again", which can't fix a missing GRANT. It now says the fault is
  on our end, not the user's.

### A failed submission loses the form

**Done 2026-10-09**, in two parts, because the form was lost two ways:

- A Server Action that THROWS (browser offline, server crash) rejected
  into the error boundary, and `app/error.tsx` replaced the route.
- A returned error lost it too, which the audit missed: React resets every
  uncontrolled field when a `<form action={fn}>` submission finishes,
  error or not (react-dom's `startHostTransition` queues
  `requestFormReset` before the action runs). So a returned "You already
  have an account with that name" blanked the name.

Every `useActionState` form now uses `useActionForm()`
(`components/useActionForm.ts`). It submits from `onSubmit` and dispatches
inside its own transition, which React doesn't reset. `action` stays on the
form, so a submit before hydration still posts natively. Its action is
wrapped in `callAction()`, which turns a throw into an inline `{ error }`
with the same three-case copy as `app/error.tsx` (`lib/thrownError.ts`),
and passes `redirect()` / `notFound()` through via `unstable_rethrow`. The
13 direct calls in `startTransition` go through `callAction()` too. Test:
`components/useActionForm.test.tsx`, including a control that pins
React's reset behaviour.

`experimental.useOffline` was considered and not used. It holds a failed
action pending and replays it, and a replay of a write whose response was
lost (it committed, the reply didn't arrive) posts it twice.

**Done, related (2026-10-09):** "Try again" after a thrown create is a
retry of a write that may already have landed. QuickAddBar already sent an
`idempotency_key`; AddTransactionForm now does too, transfers included
(the key rides on the outgoing leg only, since the unique index is
`(userid, idempotency_key)` and both legs land in one statement). Its key
is per SUBMISSION (`lib/idempotency.ts`): an identical resend reuses it,
an edited one gets a new key, so a retry never returns the old row and
silently drops the edit. QuickAddBar, which used to key per fill of the
form and had that gap, now uses the same rule. Not exercised against a
real database: the transfer 23505 path is untested beyond types.

**Not verified in a running app:** a real offline submit, and that a
redirecting action dispatched this way still navigates (the test pins
that `redirect()` propagates; Next's `RedirectBoundary` handling it is
taken from `server-action-reducer.js`, not observed).

### Not an open item: a missing RLS policy looks like an empty list

RLS filters rows, it doesn't raise an error, so a table missing its
SELECT policy returns `[]`. No app code can tell that apart from a user
with no data. It isn't solvable at runtime. **Covered by
`docs/rls-isolation-test.sql`**, which asserts the policies exist and
isolate. Run it after any migration (see that file's header).

## Streak: redefined as days opened (2026-10-10)

**Status: decided, scheduled after Batch 1.2 and the launch blockers. Not
built. The dashboard strip is hidden meanwhile; its code stays in place.
Built as part of the activity-table job, not on its own: see "The fix:
one activity table, one job" under `record_login()` below.**

**Update 2026-12-01:** the activity record is built by the Founding 50
branch (migration 84): `user_activity_days`, one row per day opened,
written by `record_day_opened()` from a client effect. The streak itself
is still hidden and `record_login()` still writes on render. See
"Founding 50: what counts as a day, and when the window starts".

### Why it was hidden

Phase 6.75 item 3 specified a streak of days the books were kept current,
not days a transaction was logged. As built, `deriveLoggingStreak()`
(`lib/streak.ts`) counts consecutive days with at least one
`transaction_date`, fed by `getLoggingStreak()` (`lib/db/dashboard.ts`).
So a day with nothing to log breaks it, and a week of spending nothing
breaks it every day. That rewards spending, which inverts the app's first
rule. A relabel can't fix it, because the incentive stays. The grace
ledger the code expects was never built: `graceDates` is always `[]`, so
the `grace` state never renders.

### The new definition

A day counts if the user **opened Sorrel** that day. Whether they logged
a transaction doesn't matter. The habit worth building is awareness, not
spending.

- The source is the shared activity table (`userid, seen_at`), not a
  streak-only table. The streak is its day-wise reading: a day counts if
  it has any row, bucketed in the user's timezone. The earlier sketch of a
  separate `(userid, date)` table is superseded. One source, so the streak
  and "since you were last here" can't disagree about whether you visited.
- Streak = consecutive days with a row, ending today or yesterday.
- No grace days at first. When the bar is "you looked", a missed day is
  genuinely missed. Revisit only if real usage shows otherwise.

### Where the write happens: an explicit server action

Decided 2026-10-10. Not from a page render: the dashboard already has a
render side effect (flagged in Section 6b), and CLAUDE.md now says a page
render never writes. **Do not extend `record_login()`.** It runs on every
full page load and every dashboard view, which is already wrong (see
"`record_login()` writes on every page load" below). Adding a second write
to it compounds that rather than reusing a safe path.

### No history: start clean

There is no check-in history, so past streaks can't be recomputed. The new
counter starts at zero for everyone. The old `current`/`longest` values
are not carried forward or shown next to the new metric. "Longest 9 days"
measured something else, and a stale 9 next to a fresh 0 is worse than
starting clean.

The activity table's backfill (one row per user from `lastlogin`) can add
at most one day to a new streak, and only a day that really had a visit.
That's consistent with starting clean: it carries no transaction-based
history forward.

### Display fixes to make when it's built

- Mark today explicitly in every state, visibly, not only while it's
  empty and not only in the sr-only list. Today, only `today-pending`
  (40% gold) sets it apart; once logged it looks like any other day.
- Drop the duplicate: `LoggingStreakStrip` renders the bare `{current}`
  and also `formatStreakLine()` ("N days current"). Keep one.
- Give each dot state a distinct, labelled meaning. The `unearned`
  outline currently means both "missed" and "hasn't happened yet", which
  is why the strip can't be read.

### Other streak surfaces: off too (2026-10-10, `11bad55`)

Every other place that read `getLoggingStreak()` is off as well, so it
has no callers until the rebuild:

- the save milestone toast ("7-day streak", fired from
  `lib/actions/transactions.ts`). This was the most direct "log to keep it
  going" nudge. `"streak"` stays in the `Milestone` type for the rebuild.
- the return-summary fact "N-day streak going" (`lib/actions/activity.ts`)
- the onboarding copy (`DashboardOnboarding.tsx`) no longer mentions a
  streak. This one was removed, not hidden: a new user shouldn't be
  promised something they won't see. Put it back when the streak returns.

## `record_login()` writes on every page load (2026-10-10)

**Status: open, recorded for the fix pass. Not blocking Batch 1.2. One
job with the streak rebuild and the last-seen value; see "The fix: one
activity table, one job" at the end of this entry.**

`app/(app)/layout.tsx` calls `recordLogin()`, which runs `record_login()`.
That function reads the profile's name fields and the prior `lastlogin`,
stamps `lastlogin = now()`, and returns the old values. The dashboard page
calls it too. It's `cache()`d, so one request makes one call.

### When it fires

Next's partial rendering doesn't re-run a shared layout on client-side
navigation, so this isn't literally every navigation. It fires on:

- every full page load or refresh of any `(app)` route, through the layout
- **every dashboard render**, including client-side navigation to it,
  because the page calls `recordLogin()` itself

The dashboard is the landing page (login and `/auth/confirm` both redirect
there). So in practice it fires on most visits and several times in most
sessions. "Not every navigation" doesn't mean infrequent.

### The greeting is unaffected

**The Welcome / Welcome back greeting reads neither `profiles.lastlogin`
nor anything `record_login()` returns. It reads a browser-session cookie
(`sorrel_first_session`), which `markSessionStart()` sets when `login()`
or `/auth/confirm` creates a session, before any authenticated page has
rendered, so the per-render write can't change it.**

The cookie is not independent of `lastlogin`, though: `markSessionStart()`
decides it by calling `hasLoggedInBefore()`, which reads `lastlogin`. So
the per-render write doesn't affect the greeting within a session, but
the greeting still depends on that write having happened in an earlier
one (see "Who reads `lastlogin`" below).

Traced: a returning user's `login()` reads `lastlogin` (still the previous
session's last page view, not null), deletes the cookie, and gets
"Welcome back". A first-ever user arrives through `/auth/confirm` with
`lastlogin` null, the cookie is set, and they get "Welcome" for that
browser session. Later views in the same session don't change it.

Written-down consequences of the cookie, accepted:

- The cookie is present only for a first-ever session. If it's missing,
  the user is treated as returning. So a new device, another browser or
  cleared cookies give a returning user **"Welcome back"**, which is
  correct: each of those means signing in through `login()`, which finds
  `lastlogin` set. Losing the cookie can't make a returning user see
  "Welcome".
- The reverse can happen. A first-ever user whose cookie goes away during
  their first session sees "Welcome back" early. For example, they close
  the browser while the Supabase session stays alive, so the next visit
  needs no sign-in. The code chooses that side on purpose: a new user
  hearing "Welcome back" is harmless, and a returning user hearing
  "Welcome" is not (`hasLoggedInBefore()`).
- A password-recovery link creates a session without `markSessionStart()`.
  A user who had never signed in before gets "Welcome back".

### (a) A write per view, forever

One `UPDATE profiles` per full load or dashboard view, per user. It's
awaited in the layout's `Promise.all`, so it sits on the critical path of
every authenticated route. It also fires `trg_profiles_updated_at`.

### (b) `lastlogin` doesn't mean last login

It means the last full page load or dashboard view. So does
`profiles.updated_at`: the trigger bumps it on every stamp, so it no
longer means "profile last edited" either. Anything that reads either
column as "last sign-in" or "last edit" is wrong.

Nothing reads `profiles.updated_at`: no app code, view, function or
policy (`getProfile()` selects `*` and no caller uses it). So the fix is
not a trigger patch. The cause is that `lastlogin` is activity data
living in a profile table, which makes stamping a visit look like a
profile edit. Move it out, and `updated_at` goes back to meaning "profile
edited" with no change of its own.

### Who reads `lastlogin` (this sizes the fix)

Searched app code, `lib/`, every migration and the baseline. There are
two readers, and nothing else reads it: no view, policy or other SQL
function.

1. **`hasLoggedInBefore()`** (`lib/db/profile.ts`), at session start,
   from `markSessionStart()`. It only checks null against not null.
   **The greeting depends on this.**
2. **`record_login()`'s returned prior value**, which becomes
   `previousLoginAt` and is used only by the dashboard's return summary
   ("since you were last here"):
   - the gate: the summary shows only if `previousLoginAt` is more than
     4 hours old (`AWAY_MS`, `lib/actions/activity.ts`)
   - the window: `getActivitySince()` counts rows with `created_at` after
     it
   - the label: `sinceLabel()` ("yesterday", "Tuesday", ...)

   Because every view restamps it, the summary really means "since your
   last page view, if that was more than 4 hours ago". Landing on any
   other page first (a bookmarked `/transactions`, say) restamps it, and
   the dashboard you open next shows no summary.

Not a reader, but tied in: `record_login()` also returns the name fields,
which the layout uses for the sidebar identity and the dashboard for the
greeting name. Taking it out of the layout needs a plain profile read in
its place.

### The fix: one activity table, one job

Decided 2026-10-10. **This is one job, not three.** The check-in streak,
the "since you were last here" last-seen value, and getting activity data
off `profiles` all come from the same new table. Build them together in
the fix pass. Building any one alone either adds a second activity source
or leaves `lastlogin` in place with a reader.

Same principle as the "leaves the set" classifier: one source, read
different ways by different features. **No feature grows its own
last-seen value.** If a new feature needs one, it's another reading of
this table.

An earlier draft of this section proposed stamping `lastlogin` once per
session start and carrying the prior value in a cookie. That's
superseded: Supabase sessions refresh for a long time, so a user who never
signs out would never start a new session and never see the summary
again.

#### Shape: `(userid, seen_at)`, append-only

- **Columns:** `userid` (FK to `profiles(id)` `ON DELETE CASCADE`, like
  every user table, so account deletion clears it), `seen_at
  timestamptz`, and a generated
  `hour_bucket = date_trunc('hour', seen_at at time zone 'UTC')`.
- **Throttle in the database**, the same way `recurring_tx_no_double_post`
  makes recurring generation idempotent, not in app logic: unique index on
  `(userid, hour_bucket)`, insert with `ON CONFLICT DO NOTHING`. That's at
  most one row per clock hour. Two rows a minute apart across `:00` can
  happen and do no harm. A rolling-hour check would need a lock, or a
  `NOT EXISTS` that races.
- **RLS** scoped to `auth.uid()`. Add it to `docs/rls-isolation-test.sql`.
- **Written by an explicit server action**, called from the client after
  mount on an authenticated page. Never from a render (CLAUDE.md, "A page
  render never writes"). Throttled, so most calls are a no-op insert.
- **Size:** at most 24 rows per user per day, a few in practice. Pruning
  is optional and can wait.

Why rows rather than `(userid, day)` plus a single `last_seen_at`: a
single value is overwritten by every write, so the summary's comparison
point would have to be captured before it's destroyed and held somewhere.
That's the same read-then-overwrite pattern `record_login()` gets wrong
today. With append-only rows, every point either reading needs can be
derived again at any time.

#### Reading 1: the streak (by day)

A day counts if it has any row: `seen_at::date`, which uses the session
TimeZone that `apply_user_timezone()` already sets to the user's zone.
Streak = consecutive such days ending today or yesterday. Details are in
the streak entry above.

Accepted: if a user changes timezone, past days are bucketed again under
the new zone. Storing the day at write time would freeze them, but that's
a second derived column for an edge case.

#### Reading 2: "since you were last here" (by gap)

A new visit begins when more than 4 hours have passed since the previous
view, so morning and evening are separate visits.

- **Current visit start** = the most recent row that comes after a gap of
  more than 4 hours (or the user's first row).
- **Previous visit end** = the last row before the current visit start.
- **Summary window** = (previous visit end, current visit start).

**The trap, and why this shape avoids it:** the comparison point must
be the start of the current visit, fixed for the whole visit. If it read
"the most recent view", it would move as the user browses. The summary
would empty out mid-visit, or show the same items again on every refresh.
Here the freeze is built into the definition: a visit contains no 4-hour
gap, so new rows written during it never move its start, and a refresh
recomputes the same window. The upper bound at visit start also keeps
anything done during this visit out of "since you were last here".

Before this visit's first row lands (the write follows the first render):
if the latest row is more than 4 hours old, the visit starts now and the
previous visit ended at that row. Once the row lands, the window is the
same.

Accepted: a row records the first view in its hour, so a previous visit
can look up to an hour shorter than it was. Visits really 3 to 4 hours
apart may count as two, and the window can start up to an hour early,
possibly re-including a few items. Recording the last view in each hour
would mean updating the row on every view, which is the per-view write
again.

#### Reading 3: first session

`hasLoggedInBefore()` becomes "does this user have any activity row?"
`markSessionStart()` runs at sign-in, before any page has mounted, so
rows exist only for a returning user. The cookie and the greeting work as
they do now.

#### What goes away

- `profiles.lastlogin`: no reader is left. Drop the column and its
  UPDATE grant. Update `UpdateProfilePatch` and the CLAUDE.md
  profiles-grant line to match.
- The `lastlogin` stamp in `record_login()`. Replace `record_login()` in
  the layout and the dashboard with a plain name read: it also supplies
  the sidebar identity and the greeting name.
- `previousLoginAt`. The dashboard's return summary takes its window from
  reading 2.
- Nothing changes on `profiles.updated_at` or its trigger. With the stamp
  gone, it means "profile edited" again.

#### Migration order

1. Create the table and **backfill one row per user from `lastlogin`**
   where it isn't null. Without the backfill, every existing user has no
   rows and gets "Welcome" at their next sign-in.
2. Ship the server action, the three readings and the name read.
3. Drop `lastlogin` in a later migration, once nothing deployed reads it.
4. Regenerate `lib/database.types.ts` after each migration, and run
   `docs/rls-isolation-test.sql`.

## Net-worth sparkline before an anchor: limited by the data, not a bug (2026-10-16)

`getNetWorthStat()` (`lib/db/dashboard.ts`) back-casts: each earlier
month-end is today's net worth minus the cashflow that landed since,
including transactions dated before an account's anchor, which the
balance never counts. That is consistent with the anchor model, not a
double count: a pre-anchor transaction is excluded because the anchor
figure already contains it, so the balance *before* it really was the
figure minus its effect.

The assumption is that the pre-anchor transactions are a complete record,
and the anchor exists because they usually aren't. A user who backdates a
few transactions before their anchor gets a sparkline shaped only by
those few; everything they didn't log is flat. Left as is (decided
2026-10-16). Don't re-open it as a bug without a case where the model
itself is wrong.

## Temporary code that must not ship

| Path | Purpose | Added | Status |
|---|---|---|---|
| `app/(app)/dev-projection/page.tsx` | Prints the signed-in user's safe-to-spend projection (income, obligations, daily balance, trough, cushion, result) to check it against real data. Dev-only (`notFound()` in production); reads through `getSafeToSpend()` under the user's session and RLS. | 2026-10-02 | Deleted 2026-10-06 (never committed; an earlier "deleted 2026-10-04" hadn't taken) |
| `app/db-test/page.tsx` | Data-layer test harness: ran every `lib/db` read and write as the signed-in user and printed raw PostgREST errors. **No environment gate**, so it was live in production and wrote the visitor's data. | 2026-08-15 | Deleted 2026-10-07. Isolation checks live in `docs/rls-isolation-test.sql`. |

## "fiber.reset is not a function" in the dev overlay (2026-10-04)

Seen twice; the second time on setting the safe-to-spend cushion to 0.

**The message does not come from this app's React.** The string
`fiber.reset` / `reset is not a function` appears nowhere in `react`,
`react-dom` or `next` under `node_modules`, nor in app source. `npm ls react
react-dom` resolves a single react@19.2.8 / react-dom@19.2.8, all deduped, so
it isn't a duplicate-React mismatch either.

Source: a browser extension (confirmed by the incognito check below). One
that walks the page's fiber tree -- React DevTools is the prime suspect,
though which extension wasn't isolated. Extensions run inside the page, so their
exceptions surface in Next's dev overlay looking like React internals failing.

**Before debugging a React-internals error in the overlay:**

1. Grep `node_modules/react-dom`, `react`, `next` for the exact message. No
   hit means the code throwing it isn't ours.
2. Reproduce in an incognito window with extensions disabled.
3. Read the dev-server terminal, not the overlay -- the overlay can report
   an error thrown while reporting another.

**Isolation result:** `app/(app)/dashboard/SafeToSpendHero.test.tsx` renders
the hero with its breakdown open at cushion = 0 (with and without a dip below
zero) in jsdom -- no exception, no React warning.

**Incognito check (2026-10-04):** setting the cushion to 0 with extensions
disabled -- no error. Confirms the crash came from a browser extension, not
the app. Not an app bug; nothing to fix.

**Real bug the investigation found (fixed):** the breakdown's cushion line
and obligation rows rendered through the signed `<Amount type="Expense">`,
so the cushion read "−$0.00" (and "−$300.00" beside an unsigned "Cash on
hand"). The breakdown is label-and-value, unsigned throughout; both now use
`formatCurrency`, and the test asserts it.

## Chrome ignores `var()` in a keyframe's easing (2026-10-12)

**Status: worked around at build time. Not an app bug; a browser behaviour
that will bite again.**

Inside `@keyframes`, `animation-timing-function: var(--token)` is silently
dropped and that interval runs **linear**. No console warning, no DevTools
flag; the animation just moves at constant speed. `var()` works everywhere
else, including on the `animation` property itself, so the failure only
shows up once a stagger forces the easing down into the keyframes.

Measured in Chrome 154 on one 1000ms `translateX(0 → 100px)`, sampled at
25% progress:

| Easing written as | x at 25% |
|---|---|
| `var(--e)` inside the keyframe | 25.00 (linear) |
| the same curve as a literal inside the keyframe | 28.82 |
| `var(--e)` on the `animation` property | 28.82 |

**How to spot it:** read the keyframes back.
`el.getAnimations()[0].effect.getKeyframes()[0].easing` reports `"linear"`
where you wrote a `var()`. That's how the nav icon verbs were caught:
their multi-part keyframes were all running linear.

**Fix in place:** `postcss/inline-keyframe-easing.cjs`, first in
`postcss.config.mjs`, replaces `var(--x)` in a keyframe's
`animation-timing-function` with the value `--x` is declared with on
`:root`. So `--icon-anim-ease` stays the single place the curve is written,
and the browser only ever sees a literal where it needs one. An unresolvable
`var()` there fails the build instead of shipping a linear interval, and
`postcss/inline-keyframe-easing.test.ts` runs the real `globals.css`
through the plugin in `npm test`. Two gotchas from wiring it up:
Turbopack evaluates `postcss.config.mjs` from a compiled chunk under
`.next/`, so a `"./"` plugin path resolves from there (use an absolute
path); and it loads plugins with `require()`, so the plugin is CommonJS.

### Related: `animation-delay` costs a layout pass per frame

Found in the same work. Staggering SVG parts with `animation-delay` made
Chrome run style + layout on nearly every frame of playback (12-14 per
360ms verb, traced). The same parts with the stagger built into the
keyframes (each runs the full duration and holds its start pose for its
offset) measured 0-2, the same as an unstaggered animation. Paint was 0
either way; transforms on SVG child elements do composite in current
Chrome. Prefer a held keyframe to a delay for any multi-part stagger.

### Nav icon verbs: measured cost on navigation (2026-10-12)

Measured in the dev server, alternating trials with and without the verb
(the "without" trials report reduced motion, so the click path is otherwise
identical), counterbalanced on-off-off-on per route:

| Metric | With verb | Without | Difference (95% CI) |
|---|---|---|---|
| Click -> route request starts | 11.2ms | 8.5ms | +2.7ms (0.05 to 4.85), p = 0.03, n = 16/16 |
| Click -> first paint | 980ms | 1078ms | -98ms (-464 to +299), p = 0.68, n = 16/20 |
| Response -> first paint | 800ms | 827ms | -27ms (-393 to +285), p = 0.85 |

An earlier run put the request delay at +2.6ms (1 to 5, p = 0.002), so the
figure reproduces. **Decision (2026-10-12): keep it.** The 2.7ms is the
state flag: React renders `setAnimating(true)` before the router's
transition. Triggering with an imperative `classList` would cost nothing,
but leaves React not owning the icon wrapper's class, and the first
conditional class added there later would clobber or strand the animation.
The "never delays navigation" rule exists to rule out play-then-navigate
(360ms on every click); 2.7ms is about a sixth of a frame. Deferring the
effect's `getAnimations()` read by a frame was tried and made no difference,
so that wasn't the cause.

Two measurement traps, so the next run doesn't repeat them: a covered or
minimised Chrome window reports `visibilityState: "hidden"` and stops
painting (discard those trials), and running lint, tests or a build alongside
the benchmark skewed one run by +150ms.

## Sorrel flower: the leaflet path lives in two files (2026-10-16)

`components/SorrelMark.tsx` (the brand mark: /login, nav, landing, public
layout) and `components/SorrelFlower.tsx` (the dashboard's day/night flower
and the route loader) each hold their own copy of the leaflet path.
**This duplication is deliberate. Do not deduplicate it** -- not into a
shared constant, not by parameterising SorrelMark with a stem or fold.

Why: the dashboard flower used to *be* SorrelMark, so any change to the
flower was a change to the brand mark. The flower's fold and stem
(docs/Sorrel-Flower-Animation.md) were built with SorrelMark.tsx and its
`globals.css` block byte-for-byte unchanged, so that /login could be
verified by a pixel-identical screenshot diff (it was: 0 differing bytes,
both themes, 2x). A shared constant puts the two back on one edit path and
loses that guarantee. Three lines of path data is the cheaper side of the
trade.

If the leaflet's shape is ever meant to change, change it in both files on
purpose, and re-run the /login diff.

### Cleaned up: `state="looping"` on SorrelMark (removed 2026-10-16)

SorrelLoader now renders SorrelFlower with the stem sway, because nothing
may loop the fold -- the fold means one thing, that the time of day
changed, and a loader that folded made the two indistinguishable. That
leaves SorrelMark's `"looping"` state and its `.sorrel-mark--looping`
CSS (the 1.6s fold loop and its keyframes) with no callers. They were left
in place because removing them edits the protected file, then removed in
a batch of their own (/login diffed identical before and after). The
loader's reveal delay, `--sorrel-loop-start`, was renamed
`--sorrel-loader-delay` with them, since there is no loop left to start.

`state="folded"` went next, in its own batch: once the dashboard moved to
SorrelFlower, every SorrelMark caller rendered it open. With no states
left the mark is static -- its rotations moved from CSS into SVG
`transform` attributes and its `globals.css` block was deleted. /login,
the landing page and /privacy diffed identical before and after. The
mark has no fold now; the app's motion curve lives in `--icon-anim-ease`.

### Measured cost of the fold (2026-10-16)

Traced in headless Chrome against the dev server, 56px flower: across each
1020ms fold or unfold, style + layout + paint run on 3 frames as it starts
(the class change and handoff to the compositor) and 3 as it finishes, and
on none in between. The sway costs the same 3 frames as it starts, then
nothing for as long as it loops. The leaflets are SVG children, which
composite in current Chrome (see "animation-delay costs a layout pass per
frame" above, which is also why the fold's stagger is held keyframes, not
delays).

## Pre-anchor question: an older transaction can be answered by choice (2026-11-10)

**Status: included in 62 (2026-11-10), not a follow-up.** Found while
drafting 62's tester note, before 62 reached production; folded in the
same day.

Migration 62 asks "Was it already included in that balance?" on insert,
and on an edit only when the date, amount or account changes -- a new
description must never re-open the question (the trigger and both edit
forms follow the same three). As first built, that left a transaction
already dated before its account's anchor, never asked, with no direct
way to answer "No, add it to my balance": its edit page said "Dated
before your balance of $X on <date>, so it isn't counted in that balance"
and offered nothing.

Scale on production, read-only before the push (2026-11-10): 177 of 313
transactions, 4 of 5 users, are dated before their account's anchor.

Why it went into 62 rather than after it:

- From day one of 62, opening most of those testers' transactions would
  have shown an "isn't counted" line with no way to act on it. The line
  renders only on the edit screens (the transaction form and the transfer
  editor), never in the transaction list, so it's met one transaction at
  a time rather than as a wall of labels -- but most of the ones a person
  opened would carry it. Unactionable alarm on most of what someone looks
  at is the opposite of the tone rule, and "set your balance again" asks
  for an unrelated action to clear a label they never chose.
- It isn't a migration-era backlog. Every new user sets an opening
  balance and then enters history, so every new user lands where those
  four testers are. The answer link is the missing half of the feature.
- It needs no migration and reuses the trigger: a day and one
  re-verification, against a second cycle, deploy and tester note on the
  same subject.

What shipped: the "isn't counted" line (StoredAnchorAnswer) carries "Was
this in your balance?" -- or "Change your answer" beside a stored answer
-- which opens the question for that transaction alone, with "Never mind"
to close it. Saving writes only the answer columns; the trigger fires on
that change and checks the answer against the current anchor (SRA02 if a
newer balance was set). A transfer opens it per leg, and update_transfer()
keeps the other leg's answer. docs/balance-anchor-test.sql section 3
covers answering, changing the answer, and a stale anchor.

## 62 without its answer link was live for 23 minutes (2026-11-10)

**Status: recorded; nothing to repair.** Nothing for a tester to act on,
and nothing written wrongly -- this entry exists so a later "I saw a label
I can't find" has an answer.

Times (-05:00; the migration time from Matt, the pushes from origin/main's
push log):

- **00:05** -- migration 62 pushed to production.
- **00:09:58** -- `main` pushed with head `7e651ed`: 62 merged (`0336ce9`)
  WITHOUT the "Was this in your balance?" link. I had reported main ready
  to push at that commit; the link was folded into 62 afterwards.
- **00:32:48** -- `main` pushed with head `327a6ac`, which carries the link
  (`e8f7916`). That is what testers have had since.

What a tester could have seen:

- **00:05 to about 00:10 (the old app on 62's schema, until the 00:09
  push deployed):** the deploy-order window the push plan warned about.
  The old app's "before your balance date" note disappeared (the function
  it called was gone), and a save dated before the balance date -- a
  backdated quick add, a form entry, a confirmation, or changing an older
  row's date, amount or account -- was refused with the generic "That
  didn't save, and it's not something you did." The old app didn't know
  SRA01. Nothing was written; trying again after the deploy worked.
- **About 00:10 to 00:32 (62 without the link):** a transaction dated
  before the balance date asked the question as designed. Opening an
  older one showed "Dated before your balance of $X on <date>, so it
  isn't counted in that balance" -- with NO link to answer it. That line
  still exists, now with the link beside it; the link-less version is
  what someone may remember.

Nothing was damaged: no answer can be stored without the question, a
refused save writes nothing, and production showed 0 rows with an answer
when checked after the 00:32 deploy.

Cause, and the rule it produced (CLAUDE.md "Shipping"): main was pushed at
a commit that was never meant to ship. It wasn't several commits in one
push each deploying -- Vercel builds the pushed head, and the 00:09 push's
~20 commits (including 62's earlier states) didn't deploy individually.
It was a push made at an intermediate state, followed by more work.

## Budget progress counts future-dated transactions (2026-11-10)

**Deferred deliberately; decide before commercial launch.**

Budget progress counts a future-dated transaction from the moment it is
entered. Rent dated the 28th makes the budget read "$1,850 of $2,000
spent" on the 2nd, while the balance correctly says the money hasn't
moved. Same transaction, two screens, two answers.

Migration 65 made balances count a transaction only from its date
(`counts_in_balance()`: the anchor rule AND not after the user's today),
and the safe-to-spend projection count it on that date
(`v_future_transactions`). Budget progress (`budget_progress_for_month`,
`v_budget_vs_actual`) sums by `transaction_date` within the month and
doesn't read the balance rule, so it was left as it was. Cash flow,
category spending and the streak sum by date the same way; the budget is
the one a tester will actually hit, because a bill entered early for this
month lands in this month's budget.

Production carried 12 future-dated rows (one user, 6 of them transfer
legs, 8 on Checking or Cash, the furthest 22 days ahead) when counted on
2026-11-10 (`docs/future-dated-audit.sql`, read-only).

**Raised again 2026-11-25** (Income and Spending drill-down; status
unchanged). The Spending tile counts month to date, so its drill-down
does too, while Budgets and a budget's drill-down count the whole month:
with an entry dated later this month, a budget reads higher than the same
category in the Spending summary. The summary's rows narrow the tile's own
drill-down, not the budget's (ruled the same day), so no link crosses the
two.

## Not a defect: safe to spend's low point "in the past" (2026-11-10)

**Status: no change. The projection is correct. Recorded so it isn't
looked into again.**

Reported as a production bug on Tuesday 10 November: the low point read
Wednesday 11 November, which looked like a past date; "36 days left" to
15 December looked like it started on 9 November; and a $300 expense on
checking dated 18 November didn't change safe to spend.

None of the three was a bug:

- **11 November was tomorrow.** The current date was taken from a
  tester-note filename planned for the 13th, not from the calendar.
- **36 days counts both ends: 10 November to 15 December.**
  `daysRemaining = daysBetweenInclusive(today, horizonEnd)`, and the
  `minimum` horizon is today + 35, so 35 + 1 = 36. Counting 36 days back
  from 15 December gives 9 November only if one end is counted twice.
- **The $300 on the 18th can't lower a minimum that comes before it.**
  The low point was $4,420.23 cash − $2,071.80 Active Cash Visa payment
  = $2,348.43, on the 11th. A $2,020.79 paycheck landed the same day after
  the payment, so the 18th stayed well above the low point even with the
  $300 subtracted. Safe to spend measures the lowest point, so an expense
  after that point leaves it unchanged until the expense is big enough to
  set a new, later low point.

The answers to the four questions asked, for reference:

1. The walk starts at the user's today, from `getToday()`
   (`lib/safeToSpendProjection.ts`, `for (let day = today; ...)`).
2. An overdue obligation is moved to today, not counted on its original
   date: `const date = early < today ? today : early`. The same goes for
   a past-dated one-off.
3. The low point can't fall before today: `troughDate` starts at `today`
   and only moves to a day inside the walk.
4. "Days left" and the projection share `today` and `horizonEnd`. Both
   come from `projectSafeToSpend()`, and the hero only formats them.

What it did show was real: the screen doesn't explain why the figure is
what it is. Its own builder expected it to move. That's specced in
docs/Safe-to-Spend-Why.md.

## Safe to spend doesn't say why it's the number it is (2026-11-10)

**Status: shipped 2026-11-10 (`888b7fe`, spec docs/Safe-to-Spend-Why.md).
The after-save note on the edit paths is deferred (docs/queue.md).**
Recorded late. It was raised three times in
conversation and never written down, so each time it came up it looked
like the first. That is why CLAUDE.md now says anything raised twice gets
a findings entry.

The gap: the breakdown names the low point, its date and the payment that
causes it, but never connects them to the figure. Nothing says the
figure is set by one day, or that a bill dated after that day leaves it
unchanged up to a stated amount. "No tight days in the next five weeks"
sits apart from the number above it.

Raised:

1. _date needed from Matt_: (in conversation)
2. _date needed from Matt_: (in conversation)
3. _date needed from Matt_: (in conversation)
4. **2026-11-10**: it caught the builder. A $300 expense dated 18
   November didn't move the figure, and that was reported as a production
   bug ("Not a defect: safe to spend's low point 'in the past'", above).
   First time it was written down.

## Import: findings and accepted risks (2026-11-14)

**Status: import is built on `feat/import-csv` and not deployed. These are
what building it turned up.** Spec: docs/Import-CSV.md.

### Accepted risk: a person can set `import_id` on their own rows

`transactions.import_id` is writable by `authenticated` the way every
other column of the table is, so someone calling the API directly could
attach their own transaction to their own import (or clear it). The
composite foreign key (`transactions_import_fkey`, `ON DELETE RESTRICT`)
means the import has to be theirs, so another user's import can never be
touched (checked by `docs/rls-isolation-test.sql`, section 8).

**Accepted, 2026-11-14 (Matt): it only ever affects the person's own data.**
The cost is a wrong "Imported 14 Nov" label on a row of theirs, or "Undo
this import" removing a row of theirs they had attached to it -- both their
own doing. Guarding it would mean either a trigger gated on a session
setting (as `sorrel.transfer_edit` does) or column-level grants on
`transactions`, which would also change every other write path. Revisit if
`import_id` ever drives something other than a label and an undo.

### The category rule beat the spec

docs/Import-CSV.md, step 9, says unmatched rows "come in uncategorised".
The schema doesn't allow that: `transactions_category_required` (baseline)
requires a category on every non-transfer row, and the edit form and
budgets assume one. Ruled 2026-11-14: each group of unmatched rows gets a
category the person chooses, required, with no default and nothing created
for them. A name that matches more than one category counts as unmatched.
If uncategorised transactions are ever wanted, that is a schema change of
its own (the constraint, the edit form, budgets, the category views), not
an import detail.

### Same-bill at import uses a wider window than the queue

An imported row is matched to a queue occurrence within the schedule's
tolerance **or 3 days, whichever is wider** (`IMPORT_SAME_BILL_DAYS`,
`lib/sameBill.ts`). The queue's own window is unchanged. Reason: a bank
dates a charge when it posts, so a fixed (tolerance 0) bill shows a day or
two late, and a missed match lets the queue ask "Did rent come out?" about
a bill just imported -- a double count if they tap yes. It only asks, never
links, so widening is safe. Hand-entered past rows meeting a queue item is
deferred (docs/queue.md).

### A float sum in `lib/budgetInsights.ts` (noticed 2026-11-14)

`avgSpend = priorMonths.reduce((sum, row) => sum + (row.actual_spend ?? 0), 0) / n`
sums dollars as JavaScript floats, against "Never aggregate money in
JavaScript". It feeds an average shown as a hint, so the error is a
fraction of a cent, but it is the one place found that adds floats rather
than integer cents. Raised once so far (this entry); not acted on.

## Import deployed without the policy-change email (2026-11-16)

**Status: known miss, not fixed.** Recorded 2026-11-16; raised once.

Import deployed on 2026-11-14 (merge `a3f507a`, migration 68). The privacy
policy it changed says: "If this policy changes in a way that affects how
your information is handled, we'll email you before it takes effect"
(docs/legal/privacy-and-terms.md, "Changes"). The terms say the same of a
material change. The sentence it changed -- "Everything financial in Sorrel
is information you typed in yourself" -- was false from the deploy, and no
email went out first. The tester note, docs/tester-notes/2026-11-16-import.md,
was written as a draft to send before deploy and was never sent.

Matt's decision, 2026-11-16: the email is not being sent. The note's Sent
line reads "Not sent (Matt's decision, see findings)".

**Process fix:** the merge gate in CLAUDE.md ("Shipping"). Any report that
says a branch is ready to merge starts by listing every tester note marked
to go out before deploy whose Sent line is "not yet", so an unsent
pre-deploy note is the first thing seen at merge time, not something found
afterwards.

**Related, parked:** `fix/policy-notice-by-email-or-app` (`b3fcae6`) would
change the two notice clauses to "by email or by a notice in the app". It is
held for the next policy-change email (docs/queue.md, Held).

## A transfer for a goal came off safe to spend twice (2026-11-16)

**Status: fixed, deployed 2026-11-16 (migration 69, merge `8570469`).** Raised 2026-11-16 (docs/Log-Again-and-Goal-Links.md, section 3);
confirmed 2026-11-16 (goals Phase 1 report); ruled 2026-11-16.

The goal hold (v_goal_monthly_holds, 57) measured "contributed this month"
from goal_contributions only. A $200 Checking -> Savings transfer made for
a goal lowered the spendable balance by $200 while the hold stayed at $200:
safe to spend fell from $2,500 to $2,300 for a move that should leave it
unchanged. Entering the same $200 again on the goal page was the only way
around it.

69 makes a transaction count toward a goal (transactions.goalid, Expense
rows only, a transfer's Expense leg) and puts all goal money behind one
view, v_goal_money, which progress, the holds and completion all read.
Linked, the figure stays $2,500. Unlinked transfers behave as before
($2,300). Tester note: docs/tester-notes/2026-11-16-goal-links.md.

Not built, by ruling: auto-linking a goal-funding schedule's confirmed
occurrences to its goal (docs/queue.md, Deferred). Until then a confirmed
funding transfer moves the balance but not the goal's progress.

**Update 2026-11-28 (branch `feat/goal-multi-schedule`, migration 82):**
auto-linking is built (docs/Goals-and-Import.md, ruling 1) -- a
confirmed occurrence's Expense leg takes its schedule's goal
(`trg_transactions_occurrence_goal`). Future confirmations only;
confirmations made before 82 count only when the person taps "Count them"
on the goal (`link_earlier_occurrences()`, each run through
`same_goal_money()`). The hold is now netted (ruling 3): a funded goal no
longer holds $0, it holds what its schedules don't cover this month,
using the projection's own occurrences. Consequence, raised 2026-11-28:
until someone taps "Count them", a transfer confirmed earlier in the
deploy month isn't goal money, so that month's hold is higher by it --
the tester note says so (docs/tester-notes/2026-11-28-goal-schedules.md).

## The RLS harness couldn't finish on dev from migration 62 on (2026-11-18)

**Status: done. On sorrel-dev 2026-11-18: rls-isolation-test.sql 430
rows, 0 false, ALL PASS after migration 73, and 432 rows, 0 false, ALL
PASS after 74; goal-pace-test.sql 13 rows (12 of 12 fixture checks), 0
false, ALL PASS; same-goal-money-repro.sql 5 rows, 0 false, ALL PASS
(rerun). Migrations 72-74 on sorrel-dev and production 2026-11-18
(Matt).** Raised 2026-11-18
three times (batch H's harness runs on sorrel-dev).

docs/rls-isolation-test.sql could not run to the end on sorrel-dev from
the day migration 62 reached it (2026-11-09): section 8 inserted a row
dated before its fixture account's balance date with no anchor answer
(SRA01), and section 2d checked two function signatures 62 had dropped
(`anchor_includes`' 4-argument form, `counts_toward_balance_preview`).
The last recorded full pass was 273/273 on 2026-10-29 (migration 54).
Migration 66's commit reported a pass on dev after 62; 69, 70 and 71
added sections (2i, 2j, 2k) with no run result recorded. Those sections
first ran on 2026-11-18 and found:

- 2d: `transactions_sync_goal_completed_at()` executable by anon and
  authenticated. An audit of every function in public found 13 grants
  left by the two-line `revoke ... from public` form on dev's stock
  default privileges -- the view problem CLAUDE.md already records, in
  functions. Migration 73 states them explicitly.
- 5: `v_recurring_amounts` (59) untested. Added.
- 6 and 2i: expectations written before migration 70's guard and the
  WITH CHECK/FK order (updated to the current behaviour); 2i's control
  used A_txn after section 6 had edited it to $30 (fixture; see
  docs/same-goal-money-repro.sql).

Fix to the process: every test script ends with a SUMMARY row, and a
run counts only when it says ALL PASS (CLAUDE.md, 2026-11-18).

Rows 394-395 (2i's same_goal_money() control) were the fixture, not a
real bug: docs/same-goal-money-repro.sql, run on sorrel-dev 2026-11-18,
had all 5 checks true -- a real user's $25 link and $25 hand entry pair
and "Yes" replaces it (R1); the harness's $30-vs-$25 state correctly
doesn't (R2). Its first summary read NOT PASSED only because it
expected 6 rows, not 5; fixed and rerun: 5 rows, 0 false, ALL PASS.

`username_is_available(text)`: SECURITY DEFINER and executable by anon
and authenticated since the baseline, answering "is this username
taken?" for anyone holding the anon key, with no caller (its wrapper,
checkUsernameAvailable(), is imported nowhere). Ruled 2026-11-18:
revoke from anon and authenticated, keep the function -- migration 74,
asserted in the harness's 2d.

## Import: transfers came in as spending (2026-11-20)

**Status:** deployed 2026-11-20. Migration 76 is on sorrel-dev and on
production; checked read-only before the merge: the latest migration is
20261120000076 and import_pairings is present. Main was fast-forwarded to
`37a6416` (`import-categories-transfers`) and pushed. Tester note:
docs/tester-notes/2026-11-20-import-transfers.md (Sent: not yet). Raised 2026-11-20 (a checking -> savings transfer
imported as an Expense) together with "a file with no category column gets
one category picker for every row".

Test runs on sorrel-dev (tztbebdzlezlhvsbylsf), migration 76 pushed by
Matt:
- rls-isolation-test.sql, 2026-11-20: 497 rows, 0 false, ALL PASS (run by
  Matt). The first run was NOT PASSED with 7 false rows. All seven were
  the harness's own new fixtures, not isolation failures. Three section 8
  `import_pairings` FK rows were refused by the unique transactionid
  before the FK under test. Two 2h join rows checked a category that
  section 6 edits earlier in the run. The 2h control used a category
  section 6 archives, which 76 now refuses. All fixed in `6a0f116`.
- import-transfers-test.sql, 2026-11-20: 53 rows, 0 false, ALL PASS
  (sections 1-11 present; run by Matt).
- import-test.sql, 2026-11-20: 79 rows, 0 false, ALL PASS (sections 1-12
  present; its first run with a SUMMARY row; run by Matt).

Browser checks on localhost against sorrel-dev, 2026-11-20, with ZZ test
accounts (ZZ Checking, ZZ Savings with a 10 Nov balance date, ZZ Visa):
- **A file with no category column, categorised per row:**
  - A 6-row file got Groceries ×2 (the second through "Apply Groceries to
    1 other ZZ TESCO row?"), Gasoline/Fuel, and Paychecks/Salary (through
    "Set all 1 income row…").
  - Import stayed disabled until every non-transfer row had a category.
  - A later file's TESCO row came up "Suggested from your past entries".
- **Checking -> savings transfers, created as two legs:**
  - Both transfer rows were flagged "Looks like a transfer".
  - As Transfer out to ZZ Savings, each became an Expense leg plus an
    Income leg, with no category, both carrying the import.
  - The 5 Nov leg was asked savings' own pre-anchor question. "No, add
    it" is stored on the savings leg only.
  - The preview's two balance lines matched the result: Checking $2,684.35
    and Savings $900.
- **A card payment joined to an existing Visa row:**
  - The other account defaulted to ZZ Visa from the match. The question
    read "This matches +$250.00 already on ZZ Visa… Make them one
    transfer?"
  - After "Yes", the Visa row became the Income leg. It kept 16 Nov
    against checking's 17 Nov, and its category moved to import_pairings.
  - Checking fell $250 once and the Visa balance didn't move.
  - The transfer editor showed the two-day sentence.
- **Undo of both, newest first:**
  - Each confirm was read in its own open dialog first. The Visa undo
    said "1 entry you already had stays, and goes back to how it was".
  - The Visa row came back as a plain Other Income row.
  - The ZZ accounts returned to $2,000 / $500 / $550 owed, and no
    pairings remained.
- **Network:** before Import, the one request carried the account id and
  the file's distinct dates only. Checked with a fetch wrapper on the page,
  for both files.
- **Phone width (390px iframe; the window was maximized and couldn't
  resize):**
  - Rows stack as cards with full-width selects, and there's no
    horizontal scroll (371 of 386px).
  - The description used to truncate on a phone ("ZZ TESC…") with no way
    to see the rest. **Fixed 2026-11-20** (`RowDescription`, ImportFlow):
    on a phone the description takes its own full-width line and wraps to
    two lines. Longer text is clamped there, with "Show all" / "Show less"
    on tap and `aria-expanded`. Short text stays plain, not a button.
    Checked at 390px: clamped at 2 lines, expands to the full text,
    collapses back, no horizontal scroll, no console errors. A first
    version paired `block` with `line-clamp-2`, which unclamps the text, and
    looped ("Maximum update depth exceeded"). Caught in that check and
    fixed before commit.
- **Re-importing the same file** flagged all 6 rows as duplicates.
  "Imported through" read Nov 17 for ZZ Checking.

What was wrong. Import (68) wrote every row as Income or Expense on the
chosen account. Three things followed:
- A transfer to savings lowered Spendable Cash and left savings
  unchanged.
- A card payment lowered checking while the card's balance owed stayed
  the same, so a payment schedule estimated from that balance counted it
  a second time.
- Both inflated category spending.

The phase 1 report is in the conversation of 2026-11-20. The rulings:
- Joined legs keep their own dates.
- Only plain rows can be joined.
- Undo goes in order.
- The match window is 5 days.
- No tester email.
- Rows already misimported are left alone.

What 76 does:
- A file row can be a transfer: it joins an existing plain entry, or
  creates both legs.
- `import_pairings` keeps a joined entry's prior category for undo.
- Each account a created leg lands on gets its own pre-anchor question.
- A transfer schedule's occurrence gets the same-bill question.
- `list_imports()` counts occurrences, not rows.
- Categories are checked by row number.
- Categories are per row, with on-device suggestions.
- The import's response carries a goal completion, so the bloom plays.
  That closes the queue's deferred "Bloom after an import that completes
  a goal".

A card payment imported as a transfer is counted once. Spendable Cash
minus the card schedule's `card_balance_owed` doesn't move.
docs/import-transfers-test.sql, section 9, pins it, with the old
as-spending import as the control.

A second transfer insert path: `import_transactions()` inserts both legs
inline, beside `createTransfer()`. It's noted in CLAUDE.md's transfer
bullet.

**Rows imported before 76 stay as they are** (ruling 2026-11-20). The
tester note explains undo and re-import. A "Turn into a transfer" action
for a single existing row, reusing the pairing write, is in docs/queue.md
under Deferred.

Known edges, not fixed:
- **The list shows a transfer at one date.** A joined transfer's two
  legs can sit on two days. The list places the pair at its later leg and
  shows that leg's date, even on the other account's page.
- **An undo leaves `updated_at` moved.** Undoing B restores a joined row
  from an earlier import A exactly, except `updated_at`. That row then
  counts as "edited" in A's undo confirmation.
- **A joined row can't take a schedule's occurrence (v1).** If a joined
  entry is in fact a scheduled card payment, its queue item still asks
  until it's answered.

## Import: a transfer can still come in one-sided (2026-11-24)

**Status:** merged 2026-11-24: main fast-forwarded to `d8e6e7f`
(`import-transfer-answer`), not yet pushed or deployed. Raised
2026-11-24 ("import transfers are only updating ONE account on
production, and I don't see a way to mark a row as a Transfer").

Production (ybdwqyihvbokowocvlgq), read-only counts, 2026-11-24: migration
76 applied, `import_pairings` present. One import since 76's deploy (one
user, 6 Checking rows, all Spending with a category), no transfer legs
from any import ever, and no imported row worded like a transfer. So the
one-sided transfer seen wasn't in the imports production holds now: it
was undone, or worded outside the pattern, or entered another way. Not
determinable from counts.

76 did everything right on the server -- a row set to Transfer writes or
joins both legs. The gap was in the preview:
- Every row started as Spending or Income. "Looks like a transfer" was a
  muted hint that nothing waited on.
- A flagged row's only gate was a category, and that could fill itself:
  from the file's category column, or suggested from history -- which
  every transfer imported as spending before 76 had taught.
- The wording missed common card-payment words (PMT, CRD EPAY,
  E-PAYMENT, TFR, TRNSFR).
- The type control had no visible label; on a phone it was a select
  reading "Spending".

Ruled 2026-11-24, built:
- A flagged row asks "Transfer to…" / "Keep as spending" (or income),
  neither preselected. Import waits ("say whether 2 rows that look like
  transfers are transfers"). `awaitsTransferAnswer()`,
  `lib/importTransfers.ts`.
- No category -- suggested or from the file -- and no group, shortcut or
  same-bill question for a flagged row until it's kept.
- A visible "Type" label on every row.
- Above Import, once flagged rows are kept: "2 rows that look like
  transfers will come in as spending." (`keptTransfersSentence()`).
- The wording widened: PMT, CRD EPAY, E-PAYMENT/EPAYMENT, TFR, TRNSFR,
  PAYMENT TO, PAYMENT FROM. Zelle, Venmo and Cash App never flag by
  wording (payments to people); a matching entry on another account
  still flags them.

Not done: the server doesn't re-check the answer (it never sees the
wording before Import, and a kept row is a valid row). No number moves by
itself; a tester note says what changed anyway:
docs/tester-notes/2026-11-24-import-asks-transfers.md (not before-deploy).

Browser check on localhost against sorrel-dev (tztbebdzlezlhvsbylsf),
2026-11-24, ZZ Checking ($2,000.00), ZZ Savings ($500.00), ZZ Visa
($550.00 owed), with a 3-row file (ZZ ONLINE TRANSFER TO SAV 4421 -150,
ZZ VISA AUTOPAY PAYMENT -80, ZZ TESCO STORES 0423 -12.40):
- Both transfer rows asked "Transfer to…" / "Keep as spending", neither
  chosen. Import was disabled: "To import: say whether 2 rows that look
  like transfers are transfers." "Set all" counted 1 spending row (TESCO
  only). The TESCO row showed the visible "Type" label.
- "Keep as spending" on the Visa row: the line above Import read "1 row
  that looks like a transfer will come in as spending." "Transfer to…"
  on the savings row moved focus to its account picker.
- The Visa row switched to Transfer out to ZZ Visa, the savings row to ZZ
  Savings; the kept line went away and Import enabled. Preview: Checking
  $2,000.00 -> $1,757.60, Savings $500.00 -> $650.00, Visa $550.00 ->
  $470.00 owed.
- Imported. Read-only on sorrel-dev: each transfer was an Expense leg on
  ZZ Checking and an Income leg on the other account, no category, both
  carrying the import; TESCO a plain Groceries row. No entry on ZZ Visa
  matched, so this run created both legs; joining was checked on
  2026-11-20 and the join path is unchanged.
- Undo (dialog "Undo this import? 3 transactions will be removed", read
  first): accounts back to $2,000.00 / $500.00 / $550.00 owed, and no ZZ
  rows from the run remain (read-only). No console errors.

## "Turn into a transfer" on an existing row (2026-11-20, 2026-11-24)

**Status:** shipped 2026-11-24 -- squashed to `9ac8506` and
fast-forwarded to main; migrations 80 and 81 pushed to production
(ybdwqyihvbokowocvlgq) before the deploy, checked read-only (both
recorded, transfer_conversions and 80's five functions present,
list_imports() on 81's rule). Tests and the browser check below.
Raised 2026-11-20 (deferred in docs/queue.md when
76 left misimported rows alone) and 2026-11-24 (no way to mark an
existing row as a transfer outside the import screen). Raised twice.

The action on a single plain row in the transaction editor: pick the
other account; if a plain, same-cents, opposite-direction row is there
within 5 days, offer to join them; otherwise create the other leg, with
that account's own pre-anchor question.

Ruled 2026-11-24:
1. Goal-linked rows: as import. Allowed when the linked row becomes the
   Expense leg; refused only if it would become the Income leg, "Unlink
   it from <goal> first." (An Income row can't carry a goal --
   transactions_goal_expense_only -- so the refusal holds by
   construction; the function checks it anyway.)
2. Undo after edits: allowed, like import's undo. Categories and
   grouping are restored, a created side is deleted, edits are kept, and
   the dialog says so.
3. Deleting a converted or import-joined transfer: the dialog names
   both entries and offers "Separate them instead". Import-joined
   transfers' delete dialog changed the same way.
4. undo_import reverses its own rows' conversions first and says so
   ("This also separates 2 transfers made from these rows"); it refuses
   with the exact step if a later import or conversion depends on it.

What 80 does:
- `transfer_conversions`: one row per conversion (the entry and its
  category; the joined entry and its category, or the created leg).
  Cascades from each transaction.
- `transfer_leg_refusal()`: THE check for "can this row be a leg / be
  joined". `import_transactions()` now reads it too (76's inline check
  moved, same SIP01).
- `make_transfer()`, `undo_make_transfer()`,
  `separate_import_transfer()`: SECURITY DEFINER, scoped to auth.uid().
- `undo_import()`: reverses conversions made from its rows; SIU02 ("Separate
  the transfer from <date> first.") while a conversion from an entry
  outside it joined one of its rows.
- `undo_import_conversions()`: the count for the undo dialog.
- `delete_own_account()`: conversions go first.

Separating an import-joined transfer (ruled 2026-11-24, revising the
first build, which deleted the imported side): the imported side is real
bank data, so it is KEPT. The dialog asks for its category ("This entry
from your <account> file needs a category to stand on its own"),
required, of its own type; then the entry the person had goes back to
its category and both rows stand alone. No balance moves.
`separate_import_transfer(group, category)`; SMT04 for a missing or
unfitting category. A side CREATED by "Turn into a transfer" is still
deleted on Separate -- Sorrel made it.

**No privacy-policy change** (ruled 2026-11-24). The policy's triggers
are a new processor, a bank connection, or a change in deletion
behaviour. Separating and Undo are a person's own actions on their own
entries, taken from a dialog that says what each does before it does
it -- the same footing as editing or deleting an entry. They don't
change how Sorrel handles, keeps or deletes data: nothing is removed
that the person didn't ask to remove, and imported bank data is never
removed by Separate.

Gaps closed 2026-11-24:
- **The same-bill question.** An added side that is a transfer
  schedule's waiting occurrence (both ends, this way round) is asked
  "Is this the same bill?" exactly as an imported transfer is
  (`findImportSameBill`, re-checked against the queue on the server).
  "Yes" goes through `same_bill_answer()`: both legs linked, the
  schedule stepped, so a scheduled card payment isn't counted twice.
  Undo steps the schedule back (while `same_bill_restores()` holds, the
  rule a delete follows) and forgets the answer. A joined entry isn't
  asked (v1, as import). docs/make-transfer-test.sql section 15.
- **Bulk delete** warns when the selection holds a converted or
  import-joined transfer ("1 of them was made from entries you already
  had. To keep those entries, open it and choose Separate instead." --
  reworded after the browser check, below). Separate from bulk delete is
  queued.

A swap of from and to in the transfer editor is an edit like any other:
`update_transfer()` moves accounts, never a row's type, so the old
category always fits. SMT03 (refused) is only reachable by a
service-role fix that changed a leg's type.

**On sorrel-dev, 2026-11-24.**
- 80's first push failed at statement 14 (an unescaped apostrophe in a
  comment); nothing was left behind (checked read-only: not recorded, no
  objects). Every comment and apostrophe message in 80 is now
  dollar-quoted (`173c25b`); the second push applied it.
- rls-isolation-test.sql, first run after 80: 606 rows, 2 false, NOT
  PASSED. Both were 2o's CONTROL rows: the fixture pointed
  make_transfer() at A's brokerage account, which section 3 archives, so
  it was refused (SMT01, as it should be). Test fixed (`df8cfe6`): 2o
  makes its own active account. make_transfer's archived refusal is
  unchanged and covered by make-transfer-test.sql section 4.
- `npm run types:dev` after 80 replaced the hand-written entries
  (`a4f6378`); after 81, no change.

**Browser check, sorrel-dev, 2026-11-24** (ZZ data, removed afterwards;
both ZZ accounts back to their starting balances): create, join,
Separate, Undo, the balance-date question (ZZ Savings $540 -> $555 on
"No, add it"), the same-bill question (Yes stepped the schedule; Undo
put the occurrence back in the queue), Separate on an import-joined
transfer (category required; the imported side kept), the bulk warning,
and Undo import's separates line. Three things found, fixed on the
branch (`d305ab0`, `0670c07`):
1. Undo import called a converted row "edited since the import".
   Migration 81 recreates list_imports(): a row a conversion touched
   counts as edited only when updated_at is past the conversion's
   created_at (both carry the same now() when make_transfer writes
   them). An ordinary edit, and an edit after the conversion, still
   count -- it's what warns that Undo loses edits. make-transfer-test.sql
   section 10's first version of this check aged the import with a plain
   UPDATE, which trg_transactions_created_at (migration 48) undoes, so
   all three rows read 0 under either rule; fixed (`51b160e`) by turning
   both timestamp triggers off for that one statement, as
   balance-anchor-test.sql does. Its four rows each fail on a wrong rule.
2. The Undo dialog didn't mention a same-bill schedule; it now carries
   the delete dialog's line (sameBillDeleteNote) -- it goes back on the
   schedule, or, if the schedule has moved on, when it picks up again.
3. Copy: "<name>'s" read "ZZ monthly savings's". Every possessive on a
   name a person typed is gone from the app (nine places; none in SQL).
   The bulk warning no longer repeats the sentence before it or mixes
   "--" with an em dash.

**Test runs, sorrel-dev, 2026-11-24, after 81** (run by Matt):
- make-transfer-test.sql: 82 rows, 0 false, ALL PASS (sections 1-15).
- rls-isolation-test.sql: 606 rows, 0 false, ALL PASS. (Same row count
  as the failing run: 2o's new account is a fixture, not a recorded row.)
- import-transfers-test.sql: 53 rows, 0 false, ALL PASS (sections 1-11).
- import-test.sql: 79 rows, 0 false, ALL PASS (sections 1-12).
- `npm run test:parity`: passed, reported by Matt 2026-11-24 -- its
  final line, "All N checks pass.", wasn't pasted, so N isn't recorded.
  The script exits non-zero when the CLI refuses the query or returns no
  rows ("No result rows -- the test did not run."), so a pass means it
  ran. That answers the open question further down ("`npm run
  test:parity` probably fails the same way", raised 2026-11-22): this
  run reached its result rows.

Known edges, not fixed:
- Bulk delete warns but can't separate (queued, docs/queue.md).
- The same-bill question is asked only for an occurrence already
  waiting in the confirmation queue, as import's is: a matching entry
  dated ahead of its schedule's open window isn't asked (seen in the
  browser check; by design, v1).

## Signup alerts: no notice of a new waitlist signup or beta application (2026-11-21)

**Status:** deployed 2026-11-21. Main was fast-forwarded to `307b692`
(`signup-alerts`) and pushed. Raised 2026-11-20: the operator got no alert
when someone joined the waitlist or applied to be a tester.

Production (ybdwqyihvbokowocvlgq), checked read-only before the merge,
2026-11-21:
- the latest migration is 20261120000077;
- job `signup-alerts` is active, every 5 minutes, running as postgres;
- both types are seeded at 16:08:59 UTC, so earlier signups aren't
  announced;
- the first run (16:10) succeeded;
- Vault holds `signup_alerts_resend_key` and `signup_alerts_to` (checked
  by name only) and no mode, so it sends.

Ruled 2026-11-20:
- A pg_cron job runs every 5 minutes, with no trigger, so nothing is
  added to the submission path.
- Postgres calls Resend's API directly through pg_net, with the key in
  Vault.
- At most one email per type per 15 minutes; later rows are summarised.
- The email holds counts, the type and a Supabase link, and nothing else.

No privacy-policy change: Resend is already a listed processor, and no
applicant data leaves Supabase. docs/signup-alerts-test.sql section 10
pins the email text.

Setup is recorded in docs/supabase-config.md, "Vault and scheduled jobs":
- the three Vault secrets;
- the `net` schema's PUBLIC usage, which leaves the key briefly in
  pg_net's request queue.

Test runs on sorrel-dev (tztbebdzlezlhvsbylsf), migration 77 pushed by
Matt:
- signup-alerts-test.sql, 2026-11-21: 59 rows, 0 false, ALL PASS (run by
  Matt). The first run was NOT PASSED, with 1 false row: the check
  expected `pg_get_function_identity_arguments()` without the OUT
  parameters. The test's expectation was wrong, not the signature. Fixed
  in `19264d2`.
- rls-isolation-test.sql, 2026-11-21: 542 rows, 0 false, ALL PASS (run by
  Matt; section 2n and the coverage rows for the two new tables
  included).

Live send on sorrel-dev, 2026-11-21. Recipient `delivered@resend.dev`,
a sending-only Resend key in Vault, one waitlist signup
(`zz-alert-test@example.invalid`) at 15:45:40 UTC:
- **15:45 run:** the row came 40 seconds after it, so it wasn't counted.
- **15:50 run:** status `sending`, pg_net request 9 queued.
- **15:55 run:** `sent (HTTP 200)`. `last_checked_at` moved to 15:45:40,
  the row's own `created_at`, so it won't be sent again.

Matt to confirm the email shows in Resend's Emails log. Every cron run so
far succeeded.

Still to do:
- ~~set dev's `signup_alerts_mode` back to `log`~~ -- done, confirmed by
  Matt 2026-11-21;
- the first real production alert: check `signup_alerts.last_status`
  reads `sent (HTTP 200)` after it.

## Beta applications in plain English for the dashboard (2026-11-21)

**Status:** deployed 2026-11-21. Migration 78 is on sorrel-dev and on
production. Main was fast-forwarded to `ead6ac0`
(`beta-applications-readable`) and pushed, with `dd65ffd` (this entry) on
top. Asked for 2026-11-21: the operator had no readable
way to see applications, which are stored as codes.

`public.beta_applications_readable` shows one row per application, newest
first:
- every code in the /beta form's exact words;
- `[unknown: <code>]` for a code the form doesn't have;
- times in America/New_York, plus `submitted_at` (the raw timestamp) for
  the Table Editor's Sort.

It's an operator-only view: the revoke and no grants, so only the
dashboard's owner role reads it. That is now the one named exception in
CLAUDE.md's view grant rule and in docs/view-acl-check.sql.
lib/betaApplicationReadable.test.ts fails if the view's labels and
BETA_QUESTIONS differ in either direction. Usage is in
docs/Beta-Application.md, "Reading the applications".

Checks, 2026-11-21:
- **rls-isolation-test.sql on sorrel-dev (tztbebdzlezlhvsbylsf), run by
  Matt:** 562 rows, 0 false, ALL PASS. It includes the view's rows in 2m:
  no API privilege, real reads refused, the form's wording and New York
  time as owner, unknown codes, `submitted_at` a real timestamp, and the
  view's coverage row.
- **view-acl-check.sql, read-only, on sorrel-dev and on production
  (ybdwqyihvbokowocvlgq):** 18 views checked, 0 failed, 0 operator-only
  missing. `beta_applications_readable` passes with
  `{postgres=arwdDxtm/postgres}` and security_invoker set.

## Recurring "Ends" not honoured everywhere (2026-11-22)

**Status:** deployed 2026-11-22. Migration 79 is on sorrel-dev and on
production. Main was fast-forwarded to `1a3bffb` (`recurring-ends`) and
pushed, and Matt checked it live the same day. The tester note,
docs/tester-notes/2026-11-22-recurring-ends.md, is not sent yet.

Checks after the pushes, 2026-11-22, all read-only:
- **view-acl-check.sql:** sorrel-dev: 19 views checked, 0 failed, 0
  operator-only missing. Production (ybdwqyihvbokowocvlgq): the same,
  19 / 0 / 0. `v_recurring_state` and `v_upcoming_recurring` have
  `authenticated=rDxtm`, `service_role=Dxtm` and security_invoker set.
- **Production catalog:** `recurring_nbd_rule_valid` is gone and
  `rectx_non_business_day_rule_valid` remains. Both rule functions
  exist: authenticated can execute them, anon can't.
- **Production rows:** 1 schedule is finished but active (the Income
  "After 1" one), so it is out of the forecast. 0 schedules are in C1 or
  C3, and 0 timing rules are anything but 'none'. No Safe to Spend moved.
- **rls-isolation-test.sql on sorrel-dev (tztbebdzlezlhvsbylsf), run by
  Matt, 2026-11-22:** 570 rows, 0 false, ALL PASS. That covers
  `v_recurring_state` in section 2 and both rule functions in 2d.
- **`npm run test:parity:ends` never ran.** Matt's run on 2026-11-22
  was refused with HostedMutationConsentRequiredError. The runner asked
  for `--output-format json`, and the pinned CLI (3.0.0) can't ask for
  confirmation in JSON output; the only way past is `--yes`, which is
  ruled out. Nothing was written. The earlier "both passed" covered only
  the RLS run. Fixed on the branch: the runner now pastes the TS answers
  (140 grid cases and NON_BUSINESS_DAY_RULES) into the file, the SQL
  compares them (P1 grid, P2 every scenario's state, R1 rules), and the
  CLI prints its own text output, prompt included. The verdict is the
  SUMMARY row.
- **recurring-ends-test.sql via `npm run test:parity:ends` on sorrel-dev
  (tztbebdzlezlhvsbylsf), run by Matt, 2026-11-22, after `4d5147c`:**
  247 rows, 0 false, ALL PASS. That includes the 140 P1 grid cases, P2
  on every scenario's state, and R1 (the database saves exactly
  none / before / after).
- **`npm run test:parity` probably fails the same way.**
  `scripts/leaves-spendable-set-parity.ts` also passes
  `--output-format json` to a statement that writes. Not checked or
  changed here; raised once.
- **Side effect:** the CLI's `--read-only` role (`supabase_read_only_user`)
  has no EXECUTE on `recurring_is_finished`, so read-only queries can no
  longer select from `v_upcoming_recurring` or `v_recurring_state`.
  Users aren't affected. Read-only checks go through the tables instead.
  Granting that role EXECUTE needs a ruling. Raised 2026-11-22: a schedule set to "Ends after 1 occurrence"
came back on the Recurring page for the next month after one confirm.

Phase 1 (2026-11-22) found four end comparisons that disagreed. The view
compared end_date with today. The projection compared it with the
cursor. Same-bill compared it with the adjusted due date. The Recurring
page had no check. Repro on sorrel-dev, run by Matt: 26 rows, 3 open,
9 false, NOT PASSED. Production (ybdwqyihvbokowocvlgq, read-only): 91
schedules; 3 use After N and 2 use On date. 1 was finished but still
listed: Income, After 1, one confirmed. It was already out of
v_upcoming_recurring, so no Safe to Spend was wrong.

Rulings, 2026-11-22: "Not happening" doesn't count toward N. Deleting
a confirmed transaction brings the occurrence back. A finished schedule
goes to an "Ended" section and is counted nowhere; raising N or
extending the date revives it. The last occurrence on or before the end
date stays until it's answered. Inclusion is decided on the scheduled
(cursor) date.

Migration 79 adds `recurring_is_finished()` and the view
`v_recurring_state`; `v_upcoming_recurring` filters on them.
`lib/recurringEnds.ts` is the TypeScript twin. Both are checked by
docs/recurring-ends-test.sql and `npm run test:parity:ends`.

Further rulings, 2026-11-22:
- No last-scheduled-date column; cadence stays in TypeScript.
- The form's "end date can't be before the next date" check runs only
  when the end date or the next date changes, so renaming an ended
  schedule saves (`endDateOrderError`).
- "Make recurring" with "After 1" says "This transaction counts as the
  first time, so the schedule ends straight away."
- Tester note drafted: docs/tester-notes/2026-11-22-recurring-ends.md
  (Sent: not yet; not before-deploy).

## Two CHECKs on non_business_day_rule: "earlier/later" can't save (2026-11-22)

**Status:** fixed in migration 79 on branch `recurring-ends`, not
pushed. Found 2026-11-22 while writing docs/recurring-ends-test.sql;
ruled the same day: keep none / before / after and drop
`recurring_nbd_rule_valid`. `NON_BUSINESS_DAY_RULES` (lib/businessDays.ts)
is the one set: the form maps onto it (lib/recurringTiming.ts), and
docs/recurring-ends-test.sql R1 saves each value. The parity runner
checks the database accepts exactly that set.

`recurring_transactions` has two CHECK constraints on
`non_business_day_rule`, both in the baseline and both present on
sorrel-dev and production (read-only, 2026-11-22):

- `rectx_non_business_day_rule_valid`: none / before / after
- `recurring_nbd_rule_valid`: none / forward / backward

Only 'none' satisfies both. The recurring form maps "earlier" and "later"
to 'before' and 'after' (`lib/actions/recurring.ts:264`), so saving
either should fail. `resolve_recurring_due_date()` reads before/after.
Production has 0 schedules with a rule other than 'none'. The
business-day OFFSET (`business_day_offset`) is unaffected.

## The stored timezone follows whichever browser loaded last (2026-11-25)

**Status:** reported, not changed. Raised 2026-11-25 (found while checking
the dashboard scenes) and again 2026-11-25 (Matt asked for the report).
From reading the code; not tested by travelling.

**Where.** An effect in `components/TodayProvider.tsx` compares the
browser's zone with `settings.timezone` and calls `syncTimeZoneAction`
(`lib/actions/settings.ts`) -> `updateTimeZone` (`lib/db/settings.ts`).
Added in `9aaeac0` (2026-10-06).

**How often.** It checks on every load and writes only when the zone
differs, once per zone per mount. It runs in a client effect calling a
server action, not during a render, so "a page render never writes" holds.

**When a user travels:**

- The first load renders in the old zone, saves the new one, then
  re-renders, so figures can change in front of the user.
- Stored dates (transactions, schedules, balance dates) don't move.
- "Today" can. A transaction counts toward a balance from its date
  (migration 65), so one dated at that boundary can start or stop
  counting. Flying west can move a balance until the date arrives again.
- Schedules don't move; when an item opens for confirmation, "days until"
  and the forecast can shift by a day.
- Near month end, budgets, month-to-date figures and cash flow can show a
  different month, including the previous one.
- Values derived from timestamps ("since" labels, milestone dates) can
  read a day differently.
- The greeting, scene, plant and visitor follow the new zone after the
  re-render.

**Two devices in different zones** (a laptop left on home time, a phone
that moved) switch the stored zone back and forth: each load writes its own
device's zone, so "today", and any figure resting on it, depends on which
device was opened last.

**Possible later fix:** a setting, "Use my device's timezone
automatically", default on; off keeps the stored zone. To be decided with
the queued hemisphere setting (docs/queue.md, Deferred).

## The dashboard scrolls sideways at 320px with a large figure (2026-11-25)

**Status:** noted, not fixed. Seen on sorrel-dev at 320px: the page is
346px wide in a 305px viewport. The cause is the Safe to Spend figure
(`+$110,788.61` at `text-5xl`, `app/(app)/dashboard/SafeToSpendHero.tsx`),
which can't shrink; hiding it removes the scroll. First reported the same
day as a table, which was wrong: the wide table is the cash flow chart's
screen-reader table, which is clipped and adds no width. A shorter figure
may fit. The scenes banner is not involved.


## rls-isolation-test.sql couldn't finish after migration 82 (2026-11-29)

**Status:** fixed on branch `feat/debt-goal-breakdown`, not merged. Raised
during Part A (2026-11-28) and again 2026-11-29, when the run after 83
stopped at the same place. The fix asked for during Part A was never made:
no commit, branch, stash or reflog entry carries it. `23dee8a` (Part A,
82) is the only commit that touched the line, and it added the line.

Section 8's SET NULL loop read
`select ... r.goalid, r.userid from public.recurring_transactions r`
inside a block that declares `r record` (the loop above it). PL/pgSQL
resolves `r.goalid` to the variable, not the table alias, so the run
raised `42703: record "r" has no field "goalid"` and returned no rows.
So rls-isolation-test.sql has had no recorded pass since 81
(606 rows, 0 false, ALL PASS, 2026-11-24). The alias is now `rt`. A scan
of every `docs/*-test.sql` for a FROM/JOIN alias that matches a variable
declared in its own block found no other case.

Expected after 83: 636 rows, 0 false, ALL PASS. That's 606, plus 14 from
82 (v_goal_hold_inputs' three view rows and its coverage row, one
composite FK, one SET NULL, eight function grants), plus 16 from 83
(six view rows and two coverage rows for v_card_goal_lines and
v_card_goal_breakdown, two grant rows, six 2p rows).

**Test runs, sorrel-dev (tztbebdzlezlhvsbylsf), 2026-11-29, after 83**
(run by Matt):
- rls-isolation-test.sql: 636 rows, 0 false, ALL PASS.
- debt-goal-test.sql: 93 rows, 0 false, ALL PASS.
- view-acl-check.sql (read-only): 22 views checked, 0 failed.

**Production (ybdwqyihvbokowocvlgq), 2026-11-29, after 83** (pushed by
Matt; main deployed at `1844f60`): view-acl-check.sql (read-only), 22
views checked, 0 failed.

**Browser check, localhost against sorrel-dev, 2026-12-01** (after
deploy; never recorded before): 1440 and 390, dark and light. The ZZ
Card payoff card and "Where it stands" ($447.62 - $100.00 + $40.00 +
$5.00 = $392.62); the New charges and Interest charges drill-downs
(`/transactions?goal=...&line=`), one row each, matching totals; "ZZ
Interest charges" set to Neither folds the $5.00 into New charges
(+$45.00) and shows "Mark a category as interest charges...", set back to
Interest charges restores the line. No horizontal scroll at 390. Nothing
broken.


## Founding 50: what counts as a day, and when the window starts (2026-12-01)

**Status:** ruled 2026-12-01, built on branch `feat/founding-50`
(migration 84), not merged. Raised 2026-12-01 in the Founding 50 Phase 1
report and ruled the same day. Recorded here per the findings rule
because it reopens the streak definition, which has come up twice
before (2026-10-10, and the Phase 6.75 spec before it).

1. **A "day" is a day the user opened Sorrel** (option a). Not "logged
   something or said there was nothing to log" (Phase 6.75's definition,
   option b): the streak was redefined away from logging on 2026-10-10
   because it rewards spending, and "nothing to log" was never built. The
   record is `user_activity_days (userid, day)`, primary key (userid,
   day), the day in the user's zone (`current_date` inside a request).
   Written only by `record_day_opened()` (SECURITY DEFINER, signed-in
   only), called by `components/DayOpened.tsx` from a client effect
   (the TodayProvider timezone-sync pattern), never from a render. RLS
   select own, no direct writes. This is the shared activity record the
   streak entry names ("Streak: redefined as days opened"); the streak
   itself and the `record_login()` removal are still open.
2. **The 21-day window starts at greatest(account created, PROGRAMME_START)**,
   PROGRAMME_START being this branch's deploy date: one constant,
   `PROGRAMME_START` in lib/founding.ts and `founding_programme_start()`
   in SQL, kept equal by lib/founding.test.ts. Counting starts from that
   date for everyone; there is no history before it.
3. **"First sign-in" is not recorded anywhere** (lastlogin and
   last_sign_in_at are overwritten; the auth log is kept 7 days), so the
   terms say "the 21 days after you create your account (or after
   [programme start date], if your account is older)", and the window
   and the hummingbird's weekday both read `auth.users.created_at` in the
   user's zone.

Also ruled the same day: the gift card goes to the first 50 who qualify,
the same people as the Founding 50 (terms 2.1's "later testers still get
the $15 gift card" removed); places are never reissued (a one-row
counter, `founding_places`, that only rises); hummingbird hours 7:00-16:59
(morning and afternoon bands while the roselle is open), hidden by
visitors-off; gift cards sent by hand (no new processor); the signup
gate's field renamed "Beta access code"; no residency question; the
application never says whether an invite code is valid.

Privacy: a data-handling change under the policy's own notice clause.
The policy gains "If you're a beta tester: the Founding 50" (Last
updated December 5, 2026, the programme start; first ruled December 9,
the deploy date, then moved to the start on 2026-12-01 with the gate below); the tester note
(docs/tester-notes/2026-12-01-founding-50.md) is before-deploy and Matt
emails testers first.

Expected rls-isolation-test.sql after 84: 706 rows, 0 false, ALL PASS.
That's 636, plus 9 section 1 rows and 12 section 3 rows for the three
user tables, 14 function grants (2d), 7 in 2m (where-you-heard and the
invite code, 5; the readable view, 2), 24 in 2q, and 4 coverage rows.
docs/founding-50-test.sql: 52 checks (58 with the gate, below).

**Test runs, sorrel-dev (tztbebdzlezlhvsbylsf), 2026-12-01, after 84**
(run by Matt; 84 re-applied in place for the 2026-12-09 programme start,
`founding_programme_start()` read back as `2026-12-09`, read-only):
- founding-50-test.sql: 52 rows, 0 false, ALL PASS.
- rls-isolation-test.sql: 706 rows, 0 false, ALL PASS.
- signup-alerts-test.sql: 59 rows, 0 false, ALL PASS.
- view-acl-check.sql (read-only, run by Claude): 22 views checked, 0
  failed (beta_applications_readable, recreated by 84, passes as
  operator-only).
- The two-session concurrency test: not reported, so not recorded.

**The gate (ruled 2026-12-01, later the same day): 84 and the app go to
production ahead of the start; nothing of the programme exists before
it.** One helper, `foundingLive(today)` = today >= PROGRAMME_START
(lib/founding.ts), on the viewer's day: getToday()/useToday() (the
user's zone; UTC for a visitor with no account, as `current_date` is for
anon). Before it: no `user_activity_days` row (DayOpened doesn't ask,
`recordDayOpenedAction` refuses, and `record_day_opened()` keeps
nothing), no survey line, no Founding card or invite code on Your
Sorrel, no hummingbird, no where-you-heard or invite-code question on
/beta (the form, the action and `submit_beta_application()` all neither
require nor keep them), and /privacy shows the policy in force before it
(docs/legal/privacy-before-founding-50.md, main's policy before 84, word
for word) -- the new one from that day, on the same helper. /privacy
and /beta now render per request. What 84 writes at once: the
invite-code backfill and new accounts' codes -- random, linked to
nothing, shown to nobody before the start. 84 was edited in place (never
on production); docs/84-dev-update.sql brings sorrel-dev to it.
docs/founding-50-test.sql gains section 1b (the day before: nothing
kept; on the day: kept), so it expects 58 checks;
rls-isolation-test.sql pins the start to today before 2m, so its
where-you-heard checks test the rule as it applies from the start (706
rows, unchanged). **PROGRAMME_START moved to 2026-12-05** (ruled
2026-12-01): 84, lib/founding.ts, docs/84-dev-update.sql,
founding-50-test.sql section 1, the policy's Last updated and the tester
note (relabelled "before the start date (Dec 5)"). The 2026-12-09 test
runs above were before this; sorrel-dev needs docs/84-dev-update.sql and
both scripts again. The database-side date rule and founding_status()
returning the user's own code before the start: approved 2026-12-01.

**Browser check, localhost against sorrel-dev, 2026-12-01/02**, 1440 and
390, dark and light. Live, under temporary overrides (PROGRAMME_START in
lib/founding.ts; founding_programme_start() on dev at today - 10, then
today - 20, with fixture days; the hummingbird's weekday/hours check; the
no-transactions view forced; /beta's signed-in redirect lifted -- none
committed, all removed): the progress card ("7 of 10 days so far ·
survey on Friday 11 December", invite code + Copy); the survey line on
both dashboard views; the survey sent ("You're Founding gardener #1");
the member card; the hummingbird right of the flower at 1440 and
mirrored on its left at 390, beak to the flower; /beta's where-you-heard
and, after "A friend invited me", the invite-code field; /privacy on the
new policy (Last updated December 5, 2026). Gate shut again (overrides
removed, dev restored, docs/84-dev-update.sql re-run, start read back as
2026-12-05): no card, no code, no survey line, a firefly not the
hummingbird, /beta without the two questions, /privacy on the November
29 policy signed in and out; after two dashboard loads, 0
user_activity_days rows for any user (read-only count). Note: next dev
keeps lib/legalDocuments.ts's markdown read and some route modules
until they're recompiled, so a date change can need a dev-server restart
to show; a build reads them fresh.

**Test runs, sorrel-dev (tztbebdzlezlhvsbylsf), 2026-12-01, after 84 as
edited for the gate and the 2026-12-05 start** (docs/84-dev-update.sql
applied, start read back as 2026-12-05; run by Matt):
- founding-50-test.sql: 58 rows, 0 false, ALL PASS.
- rls-isolation-test.sql: 706 rows, 0 false, ALL PASS.

**Production (ybdwqyihvbokowocvlgq), 2026-12-01, after 84** (pushed by
Matt; main deployed at `fbb778a`, a fast-forward). Read-only, by Claude:
latest migration 20261201000084; founding_programme_start() is
2026-12-05; 0 user_activity_days rows; view-acl-check.sql 22 views
checked, 0 failed. mysorrel.com before the start: /privacy serves the
November 29 policy, rendered per request (no-store); /beta has no
where-you-heard question.


## sorrel-dev's email rate limit blocks signup verification (2026-12-07)

**Status:** cause confirmed 2026-12-07: custom SMTP is off on sorrel-dev
(read by Matt). Open until Matt either sets up Resend SMTP on dev or
accepts the fixed cap. Raised 2026-12-06 and again 2026-12-07,
both times while verifying section 12's `/signup?start=now` on
sorrel-dev (tztbebdzlezlhvsbylsf). Signup refused with `429: email rate
limit exceeded` (`over_email_send_rate_limit`; the form says "Too many
attempts"). Raising the emails-per-hour limit in the dashboard didn't
clear it, because without custom SMTP Supabase's built-in mailer and
its fixed hourly cap apply (recorded in docs/supabase-config.md,
"SMTP"). Setting up Resend SMTP on dev adds no processor: Resend is
already one.

## Migration 85 reached production without its pre-push checks (2026-12-07)

**Status:** checked 2026-12-08: nothing was lost. Raised 2026-12-07
during Build B; raised again by Matt 2026-12-08 as urgent.

**Checked 2026-12-08.** Two dumps were checked on Matt's PC with a script
that ran `pg_restore` to stdout and printed only counts and the
distinct values of the two columns (no row read into context). Both
show 0 rows in the old `subscriptions` table, and every profile at the
column defaults:

- `prod-public-20261110-010014.sql`: 10 profiles, all `Free` / `Active`;
- `2026-11-28-before-82/prod.dump`, the latest production dump before
  85 (the entry below first named November 10 as the latest, which was
  wrong): 12 profiles, all `Free` / `Active`.

Production had 14 accounts when 85 ran. The 2 created after November 28
can't be checked from a dump. Nothing in the app wrote those columns:
`getPlan()` only read them, and `handle_new_user()` left them at their
defaults. Production read-only on 2026-12-08 (Target
ybdwqyihvbokowocvlgq): 85-89 applied, `billing_launch.live_at` NULL,
`billing_access_state()`'s first branch returns `beta` while it is null
(so `has_access()` blocks 0 of 14 accounts), 0 subscriptions,
customers and billing emails. origin/main contains Build A (`4049cce`).

The original entry:
Phase 1 ruling 2 said: count the old `subscriptions` table's rows and
the non-default `profiles.subscription_plan` / `subscription_status`
values on dev and production, and STOP if anything is there. CLAUDE.md
asks for a `pg_dump` before any destructive migration on production. 85
(which drops the table and both columns) was pushed to production on
2026-12-06, and neither happened for production. The latest production
dump is `prod-public-20261110-010014.sql`, a month older. What can still
be checked: Matt counts the old table's rows and those columns in that
dump himself. It contains password hashes and financial records, so it
is never read into context. Production had 14 accounts and no billing
then, so these were most likely the defaults. Payments.md section 13,
"Existing users are safe", item 2, records it as a gap.

## The Stripe portal can pause, release a schedule and lock someone out (2026-12-07)

**Status:** the schedule release is handled (ruled 2026-12-07; Sorrel's
own founding cancel). The pause is open until Matt turns it off. Raised
2026-12-07 twice: once on the portal probe, once while building the
founding cancel.

- **Cancel releases a founding schedule.** On a test clock, the
  portal's cancel on a schedule-managed subscription released the
  schedule, and Reactivate then charged $6.99. The founding payments
  were lost. Founding members now use a portal configuration with cancel
  off, and cancel in Settings → Billing (Payments.md 3.3 and 13).
- **"Pause plan" is on in the default portal configuration.** A paused
  subscription isn't trialing, active or past_due, so
  `billing_access_state()` would send a paying person to
  `/billing/ended`. Matt: Settings → Billing → Customer portal → turn off
  pausing, in the sandbox and in live mode. The founding configuration
  already has it off. Launch blocker 9.

## Build B: the founding consent links a page that doesn't exist (2026-12-07)

**Status:** open, launch blocker 9. Raised 2026-12-01 (queue:
"`/beta` header copy and `/beta/terms`") and 2026-12-07 (Build B). The
founding consent sentence reads "I've read the Founding 50 terms and
Terms of Service", with "Founding 50 terms" linking to `/beta/terms`
(`FOUNDING_TERMS_PATH`). No such route exists yet; it waits on the
brackets in docs/Founding-Gardeners.md sections 1-2 and legal review. No
founding enrollment can be agreed to until it is published.

