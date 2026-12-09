# Queue

The one written order of work. It holds pointers only: each item's detail
lives in its findings entry (docs/phase-7-findings.md) or spec. "Do this
next" means editing this file. Launch blockers live in the findings'
authoritative list, not here.

Last updated 2026-12-05.

## Next

In this order. Spec for all six: docs/Views-Search-Import-Layout.md.
Phase 1 report given 2026-11-13. #4 is shipped (see Done); the rest
wait on Matt's ruling, in this order.

1. ~~#4 — one bill shown twice~~ -- shipped 2026-11-14 (see Done).
2. **Safe-to-Spend-Why** -- shipped 2026-11-10 (see Done). Only its
   edit-path after-save note remains, and it stays deferred (below); it is
   still ahead of every feature from 3 on if Matt pulls it forward.
3. ~~#3 — account name on Coming up lines~~ -- deployed 2026-11-14
   (see Done).
4. ~~#1 + #2 — account pages (`/accounts/[id]`) and search~~ -- deployed
   2026-11-14 (see Done). The rest of "every number is a door" is under
   Deferred.
5. ~~#5 export~~ -- deployed 2026-11-14 (see Done).
6. ~~#5 import~~ -- deployed 2026-11-14 (see Done).
7. ~~#6 — dashboard layout~~ -- deployed 2026-11-14 (see Done).

Spec for the next four: docs/Log-Again-and-Goal-Links.md, in this order,
after import (deployed 2026-11-14). Raised 2026-11-16.

8. ~~Log it again~~ -- deployed 2026-11-16 (see Done). It copies the goal
   link since item 10 (deployed 2026-11-16).
9. ~~Goals, Phase 1 -- report only~~ -- reported 2026-11-16; ruled the
   same day. Order reversed by the ruling: transaction goal links first
   (they fix a confirmed double count), debt goals second.
10. ~~"Is this for a goal?" on one-time transactions -- migration 69~~ --
    deployed 2026-11-16 (see Done).
11. **Debt payoff goals that follow the card's balance -- migration 70.**
    Merged to main 2026-11-17 (`24ba18c`, `feat/debt-goals`); 70 on
    production (view-acl-check 17/0); deployed 2026-11-17. 70 on sorrel-dev
    (pushed, then docs/70-dev-update.sql for the 2026-11-17 rulings);
    debt-goal-test, rls-isolation-test and test:parity clean (Matt);
    view-acl-check 17/0; verified in the browser on dev, test rows deleted. Tester note:
    docs/tester-notes/2026-11-17-debt-goals-follow-card.md. 69 is deployed. On its own branch. Held 52 is reference only:
    re-derive, don't rebase. Liability = Credit Card or Loan through a new
    SQL twin, is_liability_account_type(), with a parity-test case.
    Completion is sticky: activity dated after it never reopens the goal.
    The bloom only in the response of the action that caused it.

Spec for the next five: docs/Motion-and-Delight.md, in this order. All
user-visible: each adds lines to the next What's new card with a new dated
cookie. Raised 2026-11-16.

12. **Motion batch A -- steps 0, 1, 2, 3, 4, 6** (foundation, small
    touches, Safe to Spend rolls, logging feels good, empty states, the
    dashboard drag). Sonnet. Merged to main 2026-11-16 (`571b1f1`,
    `feat/motion-and-delight-a`); deployed 2026-11-16. Also removed StatTile's count-up on mount (it now rolls on a
    change only, like the hero). Tester note: docs/tester-notes/2026-11-16-motion-and-delight.md.
13. **Batch B -- step 7**, app icons and home screen only. Sonnet. Merged to
    main 2026-11-16 (`03fe606`, `feat/motion-and-delight-b`); deployed
    2026-11-16. The launch bloom already exists
    (WelcomeBloom, first sign-in of the day, gated -- ruled 2026-11-16): no
    session bloom, no breathing, the mark stays static.
14. ~~**Batch C -- step 5**, goals that grow.~~ Merged `bb19676`, deployed 2026-11-17. Sonnet. After debt goals (70)
    merges: it changes the goal cards 70 touches. Its gold meter fill
    conflicts with CLAUDE.md ("gold never a meter fill"). Ruled 2026-11-16:
    CLAUDE.md wins over the doc -- the glow in A uses `--action`, and C's
    meters and leaves must follow the same rule (theme accent, never gold as
    a data colour).
15. **Batch D -- step 8**, seasons and time of day. Sonnet. After C. Note a
    hemisphere setting in Deferred when it lands.
16. **Batch E -- step 9**, your month as a story. **Opus**: it computes
    money figures and has privacy rules. After D. Phase 1 reported and
    ruled 2026-11-16. Merged to main 2026-11-17 (`cf1308f`, fast-forward
    of `feat/motion-and-delight-e`); 71 (`month_story()`, read-only) on
    sorrel-dev and production, user-day equivalence check differ = 0 on
    production. Deployed 2026-11-17. Tester note:
    docs/tester-notes/2026-11-18-month-recap.md.

Spec for the next five: docs/Decide-and-Grow.md, in this order (its
"Batches and order" table). The motion rules in docs/Motion-and-Delight.md
apply to all five. Each adds a tester note (Sent: not yet, not
before-deploy) for the next What's new card. Raised 2026-11-17.

17. **Batch I -- Coming up as a timeline.** Sonnet. Can start now. No
    migration, no write path: same data as the Coming up list, leaf from
    the hero's tightest day.
18. **Batch J -- lifetime milestones.** Sonnet. Can start now. Derived on
    read, celebrated once per device (localStorage); nothing stored in the
    database.
19. **Batch F -- the runway + "Can I afford it?"** Opus. Phase 1 (one report
    for F, G and H) given 2026-11-17; ruled the same day. Built on
    `feat/runway-what-if` 2026-11-17, verified on sorrel-dev. Merged to main
    2026-11-17 (`922e4d3`, fast-forward); deployed 2026-11-17.
    No migration. Ruled 2026-11-17: the figure keeps opening the breakdown;
    the runway opens from "See your runway" under the card and inside the
    breakdown, not from the figure (the spec's F1 said the figure).
20. **Batch G -- onboarding that grows.** Opus. After F; before any new
    testers. Ruled 2026-11-17. Built on `feat/onboarding-grows` and
    verified on sorrel-dev with a new user 2026-11-17 (every frequency,
    skip, step 3 = hero). Merged to main 2026-11-18 (`b5d2cf2`,
    fast-forward); deployed 2026-11-18. Preceded by the privacy-policy cookie
    correction on main (`e3f9c65`). No migration. Ruled 2026-11-18:
    step 2 and the bills card are only for someone whose first account is
    on or after 2026-11-18 00:00 UTC (NEW_USERS_FROM, lib/onboarding.ts);
    production then has 0 users who would see either (read-only count
    2026-11-18). Bills addition (step 3 "Add your bills", dashboard card)
    built and verified on dev 2026-11-18; the test user was deleted through
    Settings and confirmed gone. Ruled 2026-11-18: the 3 production users
    with no account see step 1 in place of the old "Add your first
    account" screen -- it is the only way in, and asks the same thing. Tester note:
    docs/tester-notes/2026-11-17-onboarding.md.
21. **Batch H -- goal pace.** Opus. After G. Built on `batch-h-goal-pace`
    2026-11-18 and verified on sorrel-dev: migration 72 (`goal_pace()`) and
    73 (function EXECUTE grants, found by the harness), and 74
    (username_is_available() revoked from anon and authenticated, ruled
    2026-11-18). 72-74 on sorrel-dev and production 2026-11-18 (Matt).
    On sorrel-dev (Matt's runs): rls-isolation-test.sql 432 rows, 0
    false, ALL PASS (after 74); goal-pace-test.sql 13 rows (12 of 12
    fixture checks), 0 false, ALL PASS; same-goal-money-repro.sql 5 rows,
    0 false, ALL PASS (rerun after its expected count was fixed).
    Merged to main 2026-11-18 (`9ebfc3c`, fast-forward); deployed
    2026-11-18.
    Browser on dev: a ZZ goal with Japan trip's
    exact figures showed "blooms in May" / "About $390 a month would bloom
    it by April"; the calendar flipped on change and since last seen, not
    on a plain load; deleted after. The real Japan trip (7e9a84e3) is
    checked by goal-pace-test section 11. No UI read
    projected_completion_date / is_on_track, so no wording changed.
    Tester note: docs/tester-notes/2026-11-18-goal-pace.md.
22. **Bug -- an expired session on a save shows the generic error.** Next
    after batch H ships. Found 2026-11-18 verifying H on dev: after the
    idle sign-out, the tab stayed on /goals, and the next save (Add
    goal) was redirected by the server action to /login, which the
    client reported as "Something on our end broke" (useActionForm:
    "An unexpected response was received from the server"). Required:
    an expired session on ANY save lands on /login?reason=timeout, never
    the generic error. Also why the idle sign-out didn't move the tab to
    /login?reason=timeout itself (components/IdleTimeout.tsx).
    Cause (2026-11-18): the proxy answered a Server Action with no
    session with a 307, which fetch follows as POST /login. And the idle
    sign-out never fired: the save failed 3 min 18 s after the page
    loaded (warning at 10 min); most likely Log out in another tab, which
    ends every session but didn't tell other tabs. Ruled 2026-11-18: a
    save with no session lands on a NEW /login?reason=expired ("Your
    session ended. Sign in to carry on."), not reason=timeout, whose
    15-minute sentence would be untrue; Log out tells the session's other
    tabs (same record as idle, "manual"). Built on
    `fix/expired-session-on-save`, verified on dev 2026-11-18: an
    expired save landed on /login?reason=expired and wrote nothing; Log
    out in one tab moved the other to /login with no input. No number
    moves, no new storage key: no tester note.
    Merged to main 2026-11-18 (`bc918b3`, fast-forward); deployed
    2026-11-18.
23. **Payments.** Spec and branch order: docs/Payments.md, section 11
    (ruled 2026-12-03): security updates (deployed), the full export
    (deployed), **Build A**, then Build B. Build A committed on
    `billing-build-a` 2026-12-05. 85 pushed to sorrel-dev
    (tztbebdzlezlhvsbylsf) 2026-12-05 by Matt; on sorrel-dev:
    rls-isolation-test.sql 893 rows, 0 false, ALL PASS;
    billing-test.sql 55 rows, 0 false, ALL PASS. `npm run types:dev`
    against sorrel-dev: no diff from the hand-written types (2026-12-05).
    Migration 86 (report_time_zone, ruled 2026-12-05 option A) on
    sorrel-dev 2026-12-05: rls-isolation-test.sql 899 rows, 0 false,
    ALL PASS; billing-test.sql 58 rows, 0 false, ALL PASS.
    Migrations 87 (sync links the customer), 88 (an email is sent only
    while still true), 89 (the missed payment) on sorrel-dev 2026-12-06:
    billing-test.sql 76 rows, 0 false, ALL PASS; rls-isolation-test.sql
    904 rows, 0 false, ALL PASS; types:dev empty diff. Stripe test-clock
    and browser verification: all 24 rows passed 2026-12-06 (trial
    ending, first charge, failed card to ended, cancel during the trial
    with no charge, portal cancel and undo, replay, deletion with the
    Stripe cancel first and with it failing, the launch window closing
    and reopening). Tester note sent 2026-12-06
    (docs/tester-notes/2026-12-06-billing-build-a.md). Merged to main
    2026-12-06 (fast-forward, `4049cce`); 85-89 pushed to production
    (ybdwqyihvbokowocvlgq) 2026-12-06 by Matt, live_at null (beta);
    on production: rls-isolation-test.sql 904 rows, 0 false, ALL PASS;
    billing-test.sql 76 rows, 0 false, ALL PASS; main deployed
    2026-12-06. The privacy and terms text
    waits for the lawyer (section 9). Section 12 (trial or pay now,
    ruled 2026-12-06) started 2026-12-06 on `billing-trial-or-pay-now`:
    no migration; npm test 1116 pass, lint clean. Browser and Stripe
    test-mode verification on sorrel-dev (tztbebdzlezlhvsbylsf),
    2026-12-06, passed so far:
    - the choice is shown with the trial selected by default;
    - the figures follow the plan;
    - changing the start or the plan unticks the box;
    - `?start=now` on enroll preselects Subscribe now, and a junk value
      falls back to the trial;
    - Subscribe now: Checkout shows "Subscribe", no trial; the welcome
      page says today $6.99, next January 6, 2027; the consent records
      start now, trial_days 0;
    - the webhook wrote the subscription active with no trial, and
      queued `enrolled` with no trial_end;
    - Settings → Billing reads "Active · $6.99 on January 6, 2027";
      enroll then says "You're subscribed";
    - the same email then sees only Subscribe now, with the trial-used
      line;
    - a trial posted from an old page is refused;
    - trial start on a second never-subscribed ZZ account: Checkout
      shows "14 days free, then $6.99 per month starting December 20,
      2026" and "Start trial"; the welcome page says "Free until
      December 20, 2026"; the webhook wrote it trialing, trial end
      December 21 04:35 UTC (December 20 in the user's zone); `enrolled`
      queued with that trial end; the consent records start trial,
      trial_days 14.
    - `/signup?start=now` (2026-12-07): the page carries the hidden
      start=now; a successful signup set the httpOnly
      `sorrel_billing_start` (a same-named JS cookie was refused); enroll
      then opened on Subscribe now. Plain `/signup` sets nothing, and
      enroll opens on the trial.
    All section 12 verification passed. Merged to main 2026-12-07 by
    Matt (fast-forward, `c532cf4`); no migration, nothing pushed to
    either database. Deployed 2026-12-07: mysorrel.com/privacy serves
    "Last updated: December 6, 2026" with the `sorrel_billing_start`
    line. No tester note: production is in beta (live_at null), so
    nothing a tester sees moved.
    **Build B** (section 3, the Founding 50 and referrals; ruled
    2026-12-07, Payments.md section 13) committed on `billing-build-b`
    2026-12-07, migration 90, not pushed anywhere. Stripe side verified
    on test clocks 2026-12-07 (founding monthly from January 31, annual,
    a reward mid-discount, a plain reward, cancel and undo, cancel to
    the end, cancel in the free months); npm test 1134 pass, tsc and
    lint clean. 90 pushed to sorrel-dev by Matt 2026-12-08:
    billing-build-b-test.sql 94 rows, 0 false, ALL PASS;
    billing-test.sql 76 rows, 0 false, ALL PASS; rls-isolation-test.sql
    996 rows, 0 false, ALL PASS; existing-users-safe-test.sql 21 rows, 0
    false, ALL PASS; types:dev regenerated (`1a3c104`, two small
    corrections to the hand-written types); the Go-Live comparison (after
    90, window closed, resubscribed) passed (Payments.md 13). The founding
    enrollment through Checkout and the webhook passed 2026-12-08. Before live_at on
    production (not before deploy; ruled 2026-12-08, the wording is gated
    on go-live): the tester note
    (docs/tester-notes/2026-12-07-billing-build-b.md), with the launch
    notice. Before
    live_at on production: launch blocker 9 (`/beta/terms`, portal
    pause off).

## Launch blockers still open

See docs/phase-7-findings.md, "Launch blockers". As of 2026-11-10, 3
(WCAG; its repo-state notes say fixed, but it isn't struck through), 5
(custom SMTP) and 8 (verify the error-handling pass in a production build)
aren't struck through. Added 2026-12-07: 9 (billing go-live:
`/beta/terms`, the portal's pause turned off).

## For the next tester note

Lines waiting to go into the next note Matt sends (format:
docs/tester-notes/README.md). Move a line out when it's sent.

- Dashboard layout, deployed 2026-11-14: "You can now rearrange your
  dashboard: hold the grip on any card and drag it, or use the card's
  menu." Status: not yet sent.
- Batch G, onboarding (no migration, merged `b5d2cf2`, deployed 2026-11-18):
  draft in docs/tester-notes/2026-11-17-onboarding.md. No number moves for
  existing users. Next What's new card. Not before-deploy.
- Motion batch D, seasons and time of day (merged `e1db401`, deployed 2026-11-17): draft in
  docs/tester-notes/2026-11-17-seasons-and-time-of-day.md. No number moves. Next What's new
  card. Not before-deploy.
- Motion batch C, goals that grow (merged `bb19676`, deployed 2026-11-17): draft in
  docs/tester-notes/2026-11-17-goals-that-grow.md. No number moves. Next What's new
  card. Not before-deploy.
- Motion batch A (merged `571b1f1`, deployed 2026-11-16): draft in
  docs/tester-notes/2026-11-16-motion-and-delight.md. No number moves. Next
  What's new card. Not before-deploy.

## Held

| Item | Since | Held until | Where |
|---|---|---|---|
| Drop migration 82's push-window scaffolding: `goals.funding_recurringid`, the mirror trigger (`trg_goals_mirror_funding`, `mirror_goal_funding()`) and `v_goal_monthly_holds`, all unread by the app since 82 | 2026-11-28 | 2026-12-05: one week after 82's deploy (2026-11-28, `67e4481`) | docs/Goals-and-Import.md, rulings 2; migration 82's header |
| `feat/linked-goals`: migration 52, a goal's progress read from a linked account | 2026-10-26 | After the beta. It must be re-derived on top of 53, 57 and everything since, not just given a new timestamp. | Findings, "Held branches that touch goals"; the branch's own commits |
| `fix/policy-notice-by-email-or-app` (`b3fcae6`): the privacy policy's "Changes" clause and the terms' "Changes" clause say "by email or by a notice in the app" instead of "email" | 2026-11-16 | Bundle with the next policy-change email (likely public launch). Merging it without that email would itself break the current notice clause. The policy's "Last updated" dates stay as they are. | Findings, "Import deployed without the policy-change email" |

## Deferred

| Item | Recorded | Decide or do when | Where |
|---|---|---|---|
| A real "last day of the month" option and a semi-monthly frequency, together. Today onboarding's "Last day of the month" anchors a Monthly schedule's start_date on a 31st (it clamps to every month's end), and "twice a month" is two Monthly schedules. Both work with no migration but read as "Monthly on the 31st" and as two schedules. A proper frequency needs rectx_frequency_check, the cadence (lib/recurringCadence.ts) and its wording | 2026-11-17 | Unscheduled | `lib/onboarding.ts` (`lastDayAnchor`, `paycheckPlans`); docs/Decide-and-Grow.md, rulings for G |
| Hemisphere setting for the seasonal leaf. Batch D picks the season from the month, northern hemisphere; a southern-hemisphere user sees the wrong one. Needs a setting (a settings column, so a migration) and a Settings control. The doc's own note ("Note a hemisphere setting in the queue") | 2026-11-17 | Unscheduled | `lib/timeOfDay.ts` (`seasonForMonth`); docs/Motion-and-Delight.md, step 8 |
| "Use my device's timezone automatically" (default on): today the stored zone follows whichever browser loaded last. Decide together with the hemisphere setting above | 2026-11-25 | With the hemisphere setting | Findings, "The stored timezone follows whichever browser loaded last" |
| The dashboard scrolls sideways at 320px: a large Safe to Spend figure doesn't shrink (not a table, as first reported, and not the scenes banner) | 2026-11-25 | Unscheduled | Findings, "The dashboard scrolls sideways at 320px with a large figure" |
| "Separate them instead" from bulk delete. Today its dialog warns when the selection holds a converted or import-joined transfer ("To keep those entries, open each and choose Separate instead") and points to opening each; separating in bulk would need a category for every import-joined side in one dialog | 2026-11-24 | Unscheduled (`turn-into-transfer` shipped 2026-11-24) | Findings, "\"Turn into a transfer\" on an existing row" |
| Drag-and-drop library: classic `@dnd-kit/core` 6.3.1 + `@dnd-kit/sortable` 10.0.0, pinned exactly (chosen 2026-11-14: stable over active, one sortable list, small footprint; the new `@dnd-kit/react` line is 0.x). Revisit: move to the new line if classic breaks on a React upgrade, or when the new line reaches 1.0 | 2026-11-14 | On a React upgrade, or `@dnd-kit/react` 1.0 | `package.json`; `app/(app)/dashboard/DashboardSections.tsx` |
| "Every number is a door", the rest: an upcoming line opens its schedule; "(average of last 3)" opens the three confirmations it averaged; a goal's progress opens its contributions. The first three (budget spent, a category, the low-point item) shipped with #1 + #2 | 2026-11-14 | After #5 export | docs/Views-Search-Import-Layout.md, "Suggest other views" |
| Same-bill question for HAND-ENTERED past rows: a past-dated unlinked entry meeting an occurrence still waiting in the confirmation queue (today the queue asks "Did rent come out?" and "It landed" writes it twice). Import asks this for its own rows only (`findImportSameBill`, `lib/sameBill.ts`); the same match for existing rows is not built | 2026-11-14 | After import is deployed | docs/Import-CSV.md, step 12; `lib/sameBill.ts` |
| Quick add on an account's page doesn't start on that account (the full Add transaction form does) | 2026-11-14 | Unscheduled | docs/Views-Search-Import-Layout.md, "The account page" |
| Occurrences "filled" by a linked row, derived on read: the projection, Upcoming and the queue each treat an occurrence as filled while a linked row sits in its window, and the queue walks past filled cycles. The eventual shape for #4's "Yes"; v1 links and advances the cursor in one SQL function instead (ruled 2026-11-14: the derived form rewrites three readers and the queue cursor mid-beta) | 2026-11-14 | After the beta | docs/Views-Search-Import-Layout.md, item 4 |
| Budget progress counts future-dated transactions, but the balance doesn't (budget vs balance) | 2026-11-10 | Before commercial launch | Findings, same title |
| After-save "doesn't change your figure" note on the edit paths | 2026-11-10 | Unscheduled (the create-path note shipped 2026-11-10) | docs/Safe-to-Spend-Why.md, "What it costs" |
| Amount window with a lead time (1c): optional update of a variable amount before it's due, in the queue | not dated in the repo | Unscheduled | docs/Recurring-Amounts-and-Transfer-Editing.md, 1c. **No findings entry yet**: needs one with the dates it was raised |
| A statement date has no tolerance: the "enter the amount" window opens on `statement_day` wherever the statement actually posted | 2026-10-31 | When a tester hits it | Findings, "Recurring dates: what each one means" |
| Goal money columns are bare `numeric` | 2026-11-03 | After 52 is decided (it touches the views 52 replaces) | Findings, same title |
| Retire the `sorrel_signed_in` cookie. Nothing reads it for the sign-in fold any more (removed with the roselle, 2026-11-22); only the login form's "redirect never landed" check does, and nothing clears it on arrival, so it just expires after 60s. Replace that check, drop the cookie from `login()` and `/auth/confirm`, and **update the privacy policy's cookie paragraph in the same branch** (it lists the sign-in-support cookies; cookie change, so the merge-gate rule applies) | 2026-11-22 | Unscheduled | `lib/auth/signedInFlag.ts`; `app/(auth)/login/login-form.tsx`; docs/legal/privacy-and-terms.md |
| In-app "what changed" surface | 2026-11-03 | At commercial launch | Findings, "Commercial launch, not beta" |
| Forms require JavaScript | 2026-10-27 | After the beta | Findings, "Known limitation: forms require JavaScript" |
| `record_login()` writes on render, and the streak rebuilt as days opened: one job. The activity record itself (`user_activity_days`, `record_day_opened()` from a client effect) is built by the Founding 50 branch (migration 84); the streak and the `record_login()` removal remain | 2026-10-10 | After the launch blockers | Findings, "`record_login()` writes on every page load", "Streak: redefined as days opened" and "Founding 50: what counts as a day" |
| Once PROGRAMME_START has passed in every zone (the day after it): delete docs/legal/privacy-before-founding-50.md and `privacyPolicy()`'s switch (lib/legalDocuments.ts); /privacy can prerender again. `foundingLive()` itself can stay | 2026-12-01 | The day after PROGRAMME_START | Findings, "Founding 50: what counts as a day", the gate |
| Founding 50 `/beta` header copy and `/beta/terms` | 2026-12-01 | After the [brackets] are filled and 2.2 and 2.5 have legal review | docs/Founding-Gardeners.md, sections 1-2 |

## Done, still named in conversation

Listed so they aren't queued again.

- **Excel (`.xlsx`) import (no migration).** Deployed 2026-11-29.
  Main was fast-forwarded to `f59dff7` (`excel-import`) and pushed. No longer deferred: the
  Deferred row (recorded 2026-11-14, trigger "two testers ask") was
  dropped when Matt pulled it forward in docs/Goals-and-Import.md,
  Part C. `read-excel-file` 9.3.17, pinned exactly, dependencies pinned
  by `overrides`; read in a Web Worker after a pre-scan of the zip.
  Tester note: docs/tester-notes/2026-11-29-excel-import.md (deploy-day,
  via What's new). Browser check 2026-12-01 (localhost, sorrel-dev, after
  deploy): the type choice, sheet picker ("Activity (6 rows)" / "Notes")
  and header picker (row 3 found under a title row) at 390 and 1440, dark
  and light, no horizontal scroll; the 20 s timeout with a Worker that
  never replies (patched in the page, not committed): the message at
  20.2 s, the worker terminated once, the file input usable again.
  scripts/make-xlsx-fixtures.ts's zz-small.xlsx; nothing imported.
  Nothing broken.

- **"Turn into a transfer" (migrations 80, 81).** Deployed 2026-11-24.
  Main was fast-forwarded to `9ac8506` (`turn-into-transfer`, squashed);
  80 and 81 were on sorrel-dev and production before the push. A plain
  entry becomes a transfer from its editor, joining a matching entry on
  the other account or adding the other side; Undo and "Separate them
  instead" put it back, and separating an import-joined transfer keeps
  the imported side. Findings, "\"Turn into a transfer\" on an existing
  row".
- **Import: a category per row, and transfers (migration 76).** Deployed
  2026-11-20. Main was fast-forwarded to `37a6416`
  (`import-categories-transfers`); 76 was on sorrel-dev and production
  before the push. Each row gets its own category, suggested on the device
  from the person's own history. A file row can be a transfer: it joins a
  plain entry already on the other account, or creates both legs. Undo
  restores joined rows. This also delivered the deferred "Bloom after an
  import that completes a goal". Findings, "Import: transfers came in as
  spending"; docs/Import-CSV.md, 9 and 9b.

- **A transaction can be for a goal (migration 69).** Merged to main
  2026-11-16 (`8570469`, `feat/transaction-goal-links`); 69 on sorrel-dev
  and production before the push; deployed 2026-11-16. transactions.goalid
  links an expense or a transfer's Expense leg (never income); v_goal_money
  is the one source of goal money for progress, the monthly holds and
  completion. Fixes the double count: a $200 transfer to savings linked to
  its goal leaves safe to spend as it was. Optional Goal field ("Is this for
  a goal?" for a transfer leaving the spendable set), "Is this the same
  money?" after a save that links, goal named in delete confirmations, Log
  again copies the link. Checked: goal-monthly-holds-test.sql,
  rls-isolation-test.sql and test:parity on dev (Matt); view-acl-check on
  dev and production (17 views, 0 failed); the browser run on dev, all
  test rows deleted. Not checked by hand: "No, keep both", the question
  after an edit, completion by a linked transaction (the SQL test covers
  it). No bloom when a transaction completes a goal -- it arrives with 70's
  shared helper. Tester note: docs/tester-notes/2026-11-16-goal-links.md
  (Sent: not yet, next What's new card).

- **Log it again.** Merged to main 2026-11-16 (`86fb9dd`, `feat/log-again`); deployed 2026-11-16.
  "Log again" on a transaction's row (Transactions and account pages) and edit screen
  opens the add form pre-filled (account, type, category, description, amount;
  a transfer's from and to), dated today, amount selected; never saves in one
  tap. Quick add gets a "Recent" strip: the five most recent distinct
  (description, account, category) from the last 60 days, derived on read. No
  migration; no number moves. Checked by hand on sorrel-dev: expense, income and
  transfer, close-without-save, and a Recent tap through to Save; all test rows
  deleted, balances back to start. Not checked: Log again from the edit screen,
  mobile. Tester note (draft, Sent: not yet):
  docs/tester-notes/2026-11-16-log-again.md, for the next What's new card.

- **Transaction import (#5 import).** Merged to main 2026-11-14 (`a3f507a`,
  `feat/import-csv`); migration 68 on sorrel-dev and production;
  deployed 2026-11-14. CSV only, parsed in the browser (PapaParse 5.7.1,
  pinned exactly; 5 MB and 5,000-row caps); the file is never uploaded and
  its name never kept. The preview shows the balance change from the
  database's rule (`import_preview` -> `counts_in_balance`); one atomic
  function writes the confirmed rows, one atomic function undoes the batch
  (Settings > Import). Required, no-default answers: money-out sign,
  ambiguous dates, the pre-anchor question, a category for each group of
  unmatched rows (the schema needs one), and "Is this the same bill?" for
  each row that matches a queue occurrence. Tester note:
  docs/tester-notes/2026-11-16-import.md (the privacy policy changed with
  it). Checked on production by `docs/import-production-check.sql`
  (read-only). Not built: the same-bill question for hand-entered past
  rows (under Deferred). `.xlsx` is no longer deferred: see Excel import below.

- **Export from the Transactions screen, import entry and duplicate
  check, account links (#5 follow-ons).** Merged to main 2026-11-14
  (`db782c4` `feat/transactions-export-and-account-links`, `6675cbc`
  `feat/import-dupe-check-and-entry`); deployed 2026-11-14. No migration;
  no tester-visible number moves, so no tester note. Export on the
  Transactions screen exports exactly the list's filters, every matching
  row, through the list's own filter query (`selectFiltered`); Settings'
  download is the same function with no filters; the filters name the file
  and the button states its scope. A transfer's two legs always travel
  together, so a file holds the list's count plus one row per transfer.
  The Transactions screen opens the same import flow (an account filter
  preselects it), and the server now re-runs the duplicate check and
  refuses any flagged row the request doesn't mark as included. Account
  names link to `/accounts/[id]` (`components/AccountLink.tsx`) on the
  Accounts screen, the dashboard card and onboarding list, the Transactions
  table, recurring rows and Settings > Past imports. Not yet checked by
  hand: filtered-export counts against the list, the import second pass,
  and a refused unticked duplicate. Not linked, by decision: goals'
  suggested transfers, form and picker options, prose mentions.

- **Dashboard layout (#6).** Fast-forwarded to main 2026-11-14
  (`0a40d65`, `feat/dashboard-layout`); deployed 2026-11-14. Testers
  asked to drag cards directly, so the planned edit-mode and up/down
  version was never shipped. Each card has a grip (long-press on touch)
  and a menu (Move earlier / Move later / Hide); a drop saves with an
  Undo toast; the Safe to Spend hero is pinned and can't be hidden.
  Cards have a fixed size in code (small, wide, full) and flow in saved
  order: 4 columns from 1280px, 2 on a tablet, 1 on a phone. Income and
  Spending are two small sections. Stored as ordered section names
  (migration 67, on sorrel-dev and production before the merge; no
  saved layouts existed on production). Library choice and revisit
  trigger: Deferred. Not built, by choice: dense packing (it would
  break visual vs keyboard order). Tester note: no standalone note (no
  number moves). Include in the NEXT tester note: "You can now rearrange
  your dashboard: hold the grip on any card and drag it, or use the
  card's menu." Status: not yet sent.

- **Transaction export (#5 export).** Merged to main 2026-11-14
  (`d4c2dd9`, `feat/export-csv`); deployed 2026-11-14. "Download
  transactions" in Settings: a CSV of every transaction, UTF-8 with BOM,
  formula-injection guard. The column layout is import's first format
  (`lib/transactionExport.ts`): columns are only ever added at the end.
  Privacy and terms now point to the button, with email kept for
  everything else. Downloaded and checked on dev by Matt. Read only: no
  migration, no number moves. Tester note:
  docs/tester-notes/2026-11-15-export.md.

- **Account name on Coming up lines (#3).** Merged to main 2026-11-14
  (`2b40ead`, `feat/coming-up-account-name`); deployed 2026-11-14.
  Each Coming up line ends with the account, a transfer with
  both ends ("Checking → Visa"), in neutral ink. UI only: no migration,
  no number moves, so no tester note. Render tests in
  `app/(app)/recurring/ConfirmationQueue.test.tsx`.

- **Account pages and search (#1 + #2).** Merged to main 2026-11-14
  (`455ba15`, `feat/transaction-list-filters`); deployed 2026-11-14.
  One filterable list (`TransactionsView`) behind both `/transactions`
  and `/accounts/[id]`; filters in the URL (account, category, type,
  dates, text; `lib/transactionFilters.ts`). Search covers description,
  notes, category, account and an exact amount, server-side. A filter
  that matches one leg of a transfer now shows the whole transfer.
  Doors: accounts (list, dashboard, Safe to Spend breakdown), budget
  spent, category name, the low-point items. UI and reads only: no
  migration, no number moves, so no tester note.

- **"Is this the same bill?" (#4).** Merged 2026-11-14 (`e7d348e`,
  `feat/same-bill-pair`), migration 66 on sorrel-dev and production the
  same day. A schedule's next occurrence and a future-dated entry for
  the same bill were both counted (5 pairs, one user, on 2026-11-13);
  Sorrel now asks. "Yes" links the entry and steps the schedule past
  the occurrence; deleting it puts the occurrence back, or the delete
  confirmation says it won't. docs/same-bill-test.sql and
  docs/rls-isolation-test.sql passed every row on dev. Tester note:
  docs/tester-notes/2026-11-14-same-bill.md. The derived-on-read
  version is deferred (below).

- **Safe to spend says why it's the number it is.** Shipped 2026-11-10
  (`feat/safe-to-spend-why`, `888b7fe`): the cause on the closed card, the
  room after the tightest day in the breakdown, and the note after a save
  on the create paths. Spec: docs/Safe-to-Spend-Why.md. The after-save
  note on the edit paths is still deferred (below). No tester note: copy
  only, no number moved.
- **Squeeze points ("What's ahead").** Shipped 2026-10-01 (`8b67f1f`,
  `feat/whats-ahead` merged). The part still missing, tying the low point
  to the figure, is "Next" item 1.
- **The February `statementDateForCycle` bug.** Fixed 2026-10-31 (merge
  `8860140`). It wasn't February-only: any due day of 28 or later broke in
  short months. Findings, "Recurring dates", "Short months walked back to
  the wrong statement". The statement-date item still deferred above is a
  different gap.
